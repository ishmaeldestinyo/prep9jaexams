import React, { useState, useEffect } from "react";
import {
  SafeAreaView,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  StatusBar,
  Platform,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

type Question = {
  id: number;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
};

type ExamConfig = {
  year: string;
  subject: string;
};

type ExamSession = {
  config: ExamConfig;
  questions: Question[];
  currentIndex: number;
  answers: (number | null)[];
  reviewMode: boolean[];
};

type ExamResult = {
  year: string;
  subject: string;
  score: number;
  total: number;
  date: number;
};

const OPENAI_API_KEY = ""; //replace with your openai api key

const STORAGE_HISTORY_KEY = "prep9ja:history";
const STORAGE_SESSION_KEY = "prep9ja:session";

const EXAM_YEARS = ["2025", "2024", "2023", "2022", "2021", "2020", "2019"];

const SUBJECTS = [
  "Mathematics",
  "English Language",
  "Physics",
  "Chemistry",
  "Biology",
  "Economics",
  "Literature in English",
  "Government",
  "Commerce",
  "Accounting",
  "Geography",
  "Agricultural Science",
  "Christian Religious Studies",
  "Islamic Religious Studies",
  "Civic Education",
  "Computer Studies",
];

/* Helper for OpenAI */
async function callOpenAI(prompt: string): Promise<string> {
  const body = {
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content: "You are an expert JAMB examination question generator. Generate questions in valid JSON format only.",
      },
      { role: "user", content: prompt },
    ],
    max_tokens: 2000,
    temperature: 0.7,
  };

  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`OpenAI error: ${resp.status} ${text}`);
  }

  const data = await resp.json();
  return data?.choices?.[0]?.message?.content ?? "";
}

// Generate exam questions using OpenAI
async function generateExamQuestions(
  year: string,
  subject: string
): Promise<Question[]> {
  const prompt = `Generate 10 JAMB examination questions for ${subject} from the ${year} exam year. 

Format as JSON array with this exact structure:
[
  {
    "question": "Question text here",
    "options": ["A. Option 1", "B. Option 2", "C. Option 3", "D. Option 4"],
    "correctAnswer": 0,
    "explanation": "Detailed explanation of why this answer is correct"
  }
]

Requirements:
- Questions should be at JAMB difficulty level for ${year}
- Include 4 options (A, B, C, D)
- correctAnswer is the index (0-3) of the correct option
- Provide clear, educational explanations
- Make questions relevant to Nigerian curriculum
- Return ONLY the JSON array, no other text`;

  const response = await callOpenAI(prompt);

  // Parse response
  let jsonStr = response.trim();
  if (jsonStr.includes("```json")) {
    jsonStr = jsonStr.split("```json")[1].split("```")[0].trim();
  } else if (jsonStr.includes("```")) {
    jsonStr = jsonStr.split("```")[1].split("```")[0].trim();
  }

  const questions = JSON.parse(jsonStr);

  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error("Invalid questions format");
  }

  const formattedQuestions = questions.map((q, idx) => ({
    id: idx + 1,
    question: q.question,
    options: q.options,
    correctAnswer: q.correctAnswer,
    explanation: q.explanation,
  }));

  return formattedQuestions;
}

export default function Prep9jaExamApp() {
  const [screen, setScreen] = useState<"home" | "year" | "subject" | "exam" | "results">("home");
  const [selectedYear, setSelectedYear] = useState<string>("");
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [session, setSession] = useState<ExamSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<ExamResult | null>(null);
  const [history, setHistory] = useState<ExamResult[]>([]);

  // Load saved data on mount
  useEffect(() => {
    (async () => {
      try {
        const h = await AsyncStorage.getItem(STORAGE_HISTORY_KEY);
        const s = await AsyncStorage.getItem(STORAGE_SESSION_KEY);
        if (h) setHistory(JSON.parse(h));
        if (s) {
          const savedSession = JSON.parse(s);
          setSession(savedSession);
          setSelectedYear(savedSession.config.year);
          setSelectedSubject(savedSession.config.subject);
          setScreen("exam");
        }
      } catch (e) {
        console.warn("Load storage error", e);
      }
    })();
  }, []);

  // Save session automatically
  useEffect(() => {
    if (session) {
      AsyncStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
    }
  }, [session]);

  const saveHistory = async (newEntry: ExamResult) => {
    const updated = [newEntry, ...history].slice(0, 20);
    setHistory(updated);
    await AsyncStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(updated));
  };

  const handleYearSelect = (year: string) => {
    setSelectedYear(year);
    setScreen("subject");
  };

  const handleSubjectSelect = async (subject: string) => {
    setSelectedSubject(subject);
    setLoading(true);
    
    try {
      const questions = await generateExamQuestions(selectedYear, subject);
      
      setSession({
        config: { year: selectedYear, subject },
        questions,
        currentIndex: 0,
        answers: new Array(questions.length).fill(null),
        reviewMode: new Array(questions.length).fill(false),
      });
      
      setScreen("exam");
    } catch (error) {
      Alert.alert("Error", "Failed to load exam questions. Please try again.");
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const selectAnswer = (optionIndex: number) => {
    if (!session) return;
    
    const newAnswers = [...session.answers];
    newAnswers[session.currentIndex] = optionIndex;
    setSession({ ...session, answers: newAnswers });
  };

  const toggleReview = () => {
    if (!session) return;
    
    const newReviewMode = [...session.reviewMode];
    newReviewMode[session.currentIndex] = !newReviewMode[session.currentIndex];
    setSession({ ...session, reviewMode: newReviewMode });
  };

  const nextQuestion = () => {
    if (!session || session.currentIndex >= session.questions.length - 1) return;
    setSession({ ...session, currentIndex: session.currentIndex + 1 });
  };

  const previousQuestion = () => {
    if (!session || session.currentIndex <= 0) return;
    setSession({ ...session, currentIndex: session.currentIndex - 1 });
  };

  const submitExam = () => {
    if (!session) return;

    const unansweredCount = session.answers.filter(a => a === null).length;
    
    if (unansweredCount > 0) {
      Alert.alert(
        "Incomplete Exam",
        `You have ${unansweredCount} unanswered question(s). Do you want to submit anyway?`,
        [
          { text: "Review", style: "cancel" },
          { text: "Submit", onPress: calculateResults },
        ]
      );
    } else {
      calculateResults();
    }
  };

  const calculateResults = async () => {
    if (!session) return;

    let correct = 0;
    session.answers.forEach((answer, idx) => {
      if (answer === session.questions[idx].correctAnswer) {
        correct++;
      }
    });

    const result: ExamResult = {
      year: session.config.year,
      subject: session.config.subject,
      score: correct,
      total: session.questions.length,
      date: Date.now(),
    };

    setResults(result);
    await saveHistory(result);
    await AsyncStorage.removeItem(STORAGE_SESSION_KEY);
    setScreen("results");
  };

  const finishExam = () => {
    Alert.alert(
      "Finish Exam",
      "Are you sure you want to finish and see your results?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Finish", onPress: calculateResults },
      ]
    );
  };

  const retryExam = async () => {
    if (!session) return;
    
    setLoading(true);
    try {
      const questions = await generateExamQuestions(
        session.config.year,
        session.config.subject
      );
      
      setSession({
        config: session.config,
        questions,
        currentIndex: 0,
        answers: new Array(questions.length).fill(null),
        reviewMode: new Array(questions.length).fill(false),
      });
      
      setResults(null);
      setScreen("exam");
    } catch (error) {
      Alert.alert("Error", "Failed to load new questions. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const goToMainMenu = () => {
    Alert.alert(
      "Return to Main Menu",
      "Your progress will be lost. Are you sure?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          onPress: () => {
            setScreen("home");
            setSelectedYear("");
            setSelectedSubject("");
            setSession(null);
            setResults(null);
          },
        },
      ]
    );
  };

  // Home Screen
  const renderHomeScreen = () => (
    <View style={styles.screenContainer}>
      <View style={styles.logoContainer}>
        <Text style={styles.logoText}>Prep9ja Exam</Text>
        <Text style={styles.logoSubtext}>Exam Preparation Platform</Text>
      </View>

      <ScrollView
        style={styles.scrollContent}
        contentContainerStyle={styles.scrollContentContainer}
      >
        <View style={styles.contentCard}>
          <Text style={styles.welcomeTitle}>Welcome to Prep9ja Exam!</Text>
          <Text style={styles.welcomeText}>
            Prepare for your JAMB exams with AI-generated past questions from multiple years.
            Select your exam year and subject to begin practicing.
          </Text>

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => setScreen("year")}
          >
            <Text style={styles.primaryButtonText}>Start Exam</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Features:</Text>
          <Text style={styles.infoText}>📚 10 AI-Generated Questions per exam</Text>
          <Text style={styles.infoText}>⏱️ No time limit - learn at your pace</Text>
          <Text style={styles.infoText}>
            ✅ Instant feedback with detailed explanations
          </Text>
          <Text style={styles.infoText}>
            🔄 Review wrong answers before continuing
          </Text>
          <Text style={styles.infoText}>
            📊 Track your progress and scores
          </Text>
        </View>
      </ScrollView>
    </View>
  );

  // Year Selection Screen
  const renderYearScreen = () => (
    <View style={styles.screenContainer}>
      <View style={styles.headerBar}>
        <TouchableOpacity
          onPress={() => setScreen("home")}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Select Exam Year</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView
        style={styles.scrollContent}
        contentContainerStyle={styles.scrollContentContainer}
      >
        <Text style={styles.sectionTitle}>Choose Exam Year</Text>
        <Text style={styles.sectionSubtitle}>
          Select the year for past questions
        </Text>

        <View style={styles.gridContainer}>
          {EXAM_YEARS.map((year) => (
            <TouchableOpacity
              key={year}
              style={styles.gridButton}
              onPress={() => handleYearSelect(year)}
            >
              <Text style={styles.gridButtonText}>{year}</Text>
              <Text style={styles.gridButtonSubtext}>JAMB Questions</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );

  // Subject Selection Screen
  const renderSubjectScreen = () => (
    <View style={styles.screenContainer}>
      <View style={styles.headerBar}>
        <TouchableOpacity
          onPress={() => setScreen("year")}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Select Subject</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView
        style={styles.scrollContent}
        contentContainerStyle={styles.scrollContentContainer}
      >
        <View style={styles.yearBadge}>
          <Text style={styles.yearBadgeText}>📅 Year: {selectedYear}</Text>
        </View>

        <Text style={styles.sectionTitle}>Choose Your Subject</Text>
        <Text style={styles.sectionSubtitle}>
          Select a subject to start practicing
        </Text>

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#10b981" />
            <Text style={styles.loadingText}>Generating exam questions...</Text>
            <Text style={styles.loadingSubtext}>Using AI to create questions</Text>
          </View>
        ) : (
          <View style={styles.listContainer}>
            {SUBJECTS.map((subject) => (
              <TouchableOpacity
                key={subject}
                style={styles.listButton}
                onPress={() => handleSubjectSelect(subject)}
              >
                <Text style={styles.listButtonText}>{subject}</Text>
                <Text style={styles.listButtonArrow}>→</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );

  // Exam Screen
  const renderExamScreen = () => {
    if (!session) return null;

    const currentQ = session.questions[session.currentIndex];
    const userAnswer = session.answers[session.currentIndex];
    const isReviewing = session.reviewMode[session.currentIndex];
    const isAnswered = userAnswer !== null;
    const isCorrect = userAnswer === currentQ.correctAnswer;

    return (
      <View style={styles.screenContainer}>
        <View style={styles.examHeader}>
          <View style={styles.examHeaderTop}>
            <TouchableOpacity onPress={goToMainMenu} style={styles.menuButton}>
              <Text style={styles.menuButtonText}>☰ Menu</Text>
            </TouchableOpacity>
            <View style={styles.examBadge}>
              <Text style={styles.examBadgeText}>
                {session.config.subject}
              </Text>
            </View>
          </View>
          <View style={styles.examInfoRow}>
            <Text style={styles.examProgress}>
              Question {session.currentIndex + 1} of {session.questions.length}
            </Text>
            <Text style={styles.examYear}>Year: {session.config.year}</Text>
          </View>
        </View>

        <ScrollView
          style={styles.scrollContent}
          contentContainerStyle={styles.examScrollContainer}
        >
          <View style={styles.questionCard}>
            <View style={styles.questionHeader}>
              <Text style={styles.questionLabel}>Question</Text>
              <Text style={styles.questionNumber}>
                #{session.currentIndex + 1}
              </Text>
            </View>

            <Text style={styles.questionText}>{currentQ.question}</Text>

            <View style={styles.optionsContainer}>
              {currentQ.options.map((option, idx) => {
                const isSelected = userAnswer === idx;
                const isCorrectAnswer = idx === currentQ.correctAnswer;
                const showFeedback = isReviewing && isAnswered;

                let buttonStyle = [styles.optionButton];
                if (isSelected && !isReviewing) {
                  buttonStyle.push(styles.optionButtonSelected);
                }
                if (showFeedback && isCorrectAnswer) {
                  buttonStyle.push(styles.optionButtonCorrect);
                }
                if (showFeedback && isSelected && !isCorrectAnswer) {
                  buttonStyle.push(styles.optionButtonWrong);
                }

                return (
                  <TouchableOpacity
                    key={idx}
                    style={buttonStyle}
                    onPress={() => selectAnswer(idx)}
                    disabled={isReviewing}
                  >
                    <Text style={styles.optionText}>{option}</Text>
                    {showFeedback && isCorrectAnswer && (
                      <Text style={styles.feedbackIcon}>✓</Text>
                    )}
                    {showFeedback && isSelected && !isCorrectAnswer && (
                      <Text style={styles.feedbackIconWrong}>✗</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {isAnswered && !isReviewing && (
              <TouchableOpacity
                style={styles.reviewButton}
                onPress={toggleReview}
              >
                <Text style={styles.reviewButtonText}>
                  📖 Review Answer
                </Text>
              </TouchableOpacity>
            )}

            {isReviewing && (
              <View style={styles.explanationCard}>
                <View style={styles.resultBadge}>
                  <Text
                    style={
                      isCorrect ? styles.resultCorrect : styles.resultWrong
                    }
                  >
                    {isCorrect ? "✓ Correct Answer!" : "✗ Incorrect Answer"}
                  </Text>
                </View>
                <Text style={styles.explanationTitle}>Explanation:</Text>
                <Text style={styles.explanationText}>
                  {currentQ.explanation}
                </Text>
                <TouchableOpacity
                  style={styles.closeReviewButton}
                  onPress={toggleReview}
                >
                  <Text style={styles.closeReviewButtonText}>
                    Close Review
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View style={styles.navigationContainer}>
            <View style={styles.navRow}>
              <TouchableOpacity
                style={[
                  styles.navButton,
                  session.currentIndex === 0 && styles.navButtonDisabled,
                ]}
                onPress={previousQuestion}
                disabled={session.currentIndex === 0}
              >
                <Text style={styles.navButtonText}>← Previous</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.navButton,
                  session.currentIndex === session.questions.length - 1 &&
                    styles.navButtonDisabled,
                ]}
                onPress={nextQuestion}
                disabled={
                  session.currentIndex === session.questions.length - 1
                }
              >
                <Text style={styles.navButtonText}>Next →</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.submitButton}
                onPress={submitExam}
              >
                <Text style={styles.submitButtonText}>📝 Submit Exam</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.finishButton}
                onPress={finishExam}
              >
                <Text style={styles.finishButtonText}>🏁 Finish & See Results</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  };

  // Results Screen
  const renderResultsScreen = () => {
    if (!results) return null;

    const percentage = (results.score / results.total) * 100;
    const passed = percentage >= 50;
    const grade =
      percentage >= 90
        ? "A+"
        : percentage >= 80
        ? "A"
        : percentage >= 70
        ? "B"
        : percentage >= 60
        ? "C"
        : percentage >= 50
        ? "D"
        : "F";

    return (
      <View style={styles.screenContainer}>
        <View style={styles.resultsHeader}>
          <Text style={styles.resultsHeaderText}>Exam Results</Text>
        </View>

        <ScrollView
          style={styles.scrollContent}
          contentContainerStyle={styles.resultsScrollContainer}
        >
          <View style={styles.resultsCard}>
            <Text style={styles.resultsEmoji}>
              {passed ? "🎉" : "📚"}
            </Text>
            <Text style={styles.resultsTitle}>
              {passed ? "Congratulations!" : "Keep Practicing!"}
            </Text>
            <Text style={styles.resultsMessage}>
              {passed
                ? "You passed the exam! Great job!"
                : "Don't give up! Practice makes perfect."}
            </Text>

            <View style={styles.scoreCircle}>
              <Text style={styles.scorePercentage}>
                {percentage.toFixed(0)}%
              </Text>
              <Text style={styles.scoreGrade}>Grade: {grade}</Text>
            </View>

            <View style={styles.resultsDetails}>
              <View style={styles.resultDetailRow}>
                <Text style={styles.resultDetailLabel}>Correct Answers:</Text>
                <Text style={styles.resultDetailValue}>
                  {results.score} / {results.total}
                </Text>
              </View>
              <View style={styles.resultDetailRow}>
                <Text style={styles.resultDetailLabel}>Subject:</Text>
                <Text style={styles.resultDetailValue}>
                  {results.subject}
                </Text>
              </View>
              <View style={styles.resultDetailRow}>
                <Text style={styles.resultDetailLabel}>Year:</Text>
                <Text style={styles.resultDetailValue}>{results.year}</Text>
              </View>
            </View>

            <View style={styles.resultsActions}>
              <TouchableOpacity
                style={styles.retryButton}
                onPress={retryExam}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.retryButtonText}>🔄 Retry Exam</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.menuButtonSecondary}
                onPress={() => {
                  setScreen("home");
                  setSelectedYear("");
                  setSelectedSubject("");
                  setSession(null);
                  setResults(null);
                }}
              >
                <Text style={styles.menuButtonSecondaryText}>
                  🏠 Main Menu
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.changeSubjectButton}
                onPress={() => {
                  setScreen("subject");
                  setSession(null);
                  setResults(null);
                }}
              >
                <Text style={styles.changeSubjectButtonText}>
                  📚 Change Subject
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle="light-content"
        backgroundColor="#059669"
        translucent={false}
      />
      {screen === "home" && renderHomeScreen()}
      {screen === "year" && renderYearScreen()}
      {screen === "subject" && renderSubjectScreen()}
      {screen === "exam" && renderExamScreen()}
      {screen === "results" && renderResultsScreen()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f0fdf4",
  },
  screenContainer: {
    flex: 1,
  },
  logoContainer: {
    backgroundColor: "#059669",
    paddingVertical: 36,
    paddingHorizontal: 20,
    alignItems: "center",
    ...Platform.select({
      android: {
        paddingTop: 40,
      },
    }),
  },
  logoText: {
    fontSize: 40,
    fontWeight: "900",
    color: "#fff",
    letterSpacing: 2,
  },
  logoSubtext: {
    fontSize: 15,
    color: "#d1fae5",
    marginTop: 6,
    fontWeight: "600",
  },
  scrollContent: {
    flex: 1,
  },
  scrollContentContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  contentCard: {
    backgroundColor: "#fff",
    padding: 24,
    borderRadius: 16,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
    marginBottom: 16,
  },
  welcomeTitle: {
    fontSize: 26,
    fontWeight: "800",
    color: "#064e3b",
    marginBottom: 12,
  },
  welcomeText: {
    fontSize: 15,
    color: "#6b7280",
    lineHeight: 23,
    marginBottom: 24,
  },
  primaryButton: {
    backgroundColor: "#10b981",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
  },
  infoCard: {
    backgroundColor: "#ecfdf5",
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#a7f3d0",
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#065f46",
    marginBottom: 12,
  },
  infoText: {
    fontSize: 14,
    color: "#065f46",
    marginBottom: 8,
    fontWeight: "600",
  },
  headerBar: {
    backgroundColor: "#059669",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 16,
    ...Platform.select({
      android: {
        paddingTop: 16,
      },
    }),
  },
  backButton: {
    width: 70,
  },
  backButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  headerTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "700",
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#064e3b",
    marginBottom: 8,
    marginTop: 8,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: "#6b7280",
    marginBottom: 20,
    fontWeight: "600",
  },
  gridContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  gridButton: {
    backgroundColor: "#fff",
    width: "48%",
    padding: 28,
    borderRadius: 12,
    marginBottom: 12,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
    borderWidth: 2,
    borderColor: "#d1fae5",
  },
  gridButtonText: {
    fontSize: 32,
    fontWeight: "800",
    color: "#10b981",
    marginBottom: 6,
  },
  gridButtonSubtext: {
    fontSize: 12,
    color: "#6b7280",
    fontWeight: "600",
  },
  yearBadge: {
    backgroundColor: "#10b981",
    alignSelf: "flex-start",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    marginBottom: 16,
  },
  yearBadgeText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  listContainer: {
    marginTop: 8,
  },
  listButton: {
    backgroundColor: "#fff",
    padding: 18,
    borderRadius: 12,
    marginBottom: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
    borderWidth: 1,
    borderColor: "#d1fae5",
  },
  listButtonText: {
    fontSize: 16,
    color: "#064e3b",
    fontWeight: "600",
  },
  listButtonArrow: {
    fontSize: 22,
    color: "#10b981",
    fontWeight: "700",
  },
  loadingContainer: {
    alignItems: "center",
    paddingVertical: 60,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: "#065f46",
    fontWeight: "700",
  },
  loadingSubtext: {
    marginTop: 6,
    fontSize: 14,
    color: "#6b7280",
    fontWeight: "600",
  },
  examHeader: {
    backgroundColor: "#059669",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    ...Platform.select({
      android: {
        paddingTop: 16,
      },
    }),
  },
  examHeaderTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  menuButton: {
    backgroundColor: "rgba(255,255,255,0.25)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  menuButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
  examBadge: {
    backgroundColor: "rgba(255,255,255,0.25)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  examBadgeText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
  examInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  examProgress: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  examYear: {
    color: "#d1fae5",
    fontSize: 14,
    fontWeight: "600",
  },
  examScrollContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  questionCard: {
    backgroundColor: "#fff",
    padding: 20,
    borderRadius: 14,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
    marginBottom: 16,
  },
  questionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  questionLabel: {
    fontSize: 14,
    color: "#10b981",
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  questionNumber: {
    fontSize: 14,
    color: "#6b7280",
    fontWeight: "700",
  },
  questionText: {
    fontSize: 17,
    color: "#064e3b",
    lineHeight: 27,
    fontWeight: "600",
    marginBottom: 24,
  },
  optionsContainer: {
    marginBottom: 16,
  },
  optionButton: {
    backgroundColor: "#f9fafb",
    padding: 16,
    borderRadius: 10,
    marginBottom: 10,
    borderWidth: 2,
    borderColor: "#e5e7eb",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  optionButtonSelected: {
    borderColor: "#10b981",
    backgroundColor: "#ecfdf5",
  },
  optionButtonCorrect: {
    borderColor: "#10b981",
    backgroundColor: "#d1fae5",
  },
  optionButtonWrong: {
    borderColor: "#ef4444",
    backgroundColor: "#fee2e2",
  },
  optionText: {
    fontSize: 15,
    color: "#1f2937",
    flex: 1,
    fontWeight: "500",
  },
  feedbackIcon: {
    fontSize: 22,
    color: "#10b981",
    fontWeight: "800",
  },
  feedbackIconWrong: {
    fontSize: 22,
    color: "#ef4444",
    fontWeight: "800",
  },
  reviewButton: {
    backgroundColor: "#3b82f6",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  reviewButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  explanationCard: {
    backgroundColor: "#fef3c7",
    padding: 18,
    borderRadius: 10,
    borderLeftWidth: 4,
    borderLeftColor: "#f59e0b",
    marginTop: 16,
  },
  resultBadge: {
    marginBottom: 12,
  },
  resultCorrect: {
    fontSize: 16,
    fontWeight: "800",
    color: "#10b981",
  },
  resultWrong: {
    fontSize: 16,
    fontWeight: "800",
    color: "#ef4444",
  },
  explanationTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#92400e",
    marginBottom: 8,
  },
  explanationText: {
    fontSize: 14,
    color: "#92400e",
    lineHeight: 21,
    marginBottom: 14,
  },
  closeReviewButton: {
    backgroundColor: "#f59e0b",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  closeReviewButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
  navigationContainer: {
    marginTop: 8,
  },
  navRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  navButton: {
    backgroundColor: "#10b981",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 10,
    flex: 0.48,
  },
  navButtonDisabled: {
    backgroundColor: "#d1d5db",
  },
  navButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  actionRow: {
    gap: 10,
  },
  submitButton: {
    backgroundColor: "#f59e0b",
    paddingVertical: 16,
    borderRadius: 10,
    alignItems: "center",
  },
  submitButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  finishButton: {
    backgroundColor: "#8b5cf6",
    paddingVertical: 16,
    borderRadius: 10,
    alignItems: "center",
  },
  finishButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  resultsHeader: {
    backgroundColor: "#059669",
    paddingVertical: 20,
    paddingHorizontal: 20,
    alignItems: "center",
    ...Platform.select({
      android: {
        paddingTop: 24,
      },
    }),
  },
  resultsHeaderText: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "800",
  },
  resultsScrollContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  resultsCard: {
    backgroundColor: "#fff",
    padding: 28,
    borderRadius: 16,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  resultsEmoji: {
    fontSize: 72,
    marginBottom: 16,
  },
  resultsTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: "#064e3b",
    marginBottom: 8,
    textAlign: "center",
  },
  resultsMessage: {
    fontSize: 15,
    color: "#6b7280",
    marginBottom: 28,
    textAlign: "center",
    fontWeight: "600",
  },
  scoreCircle: {
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "#ecfdf5",
    borderWidth: 10,
    borderColor: "#10b981",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 28,
  },
  scorePercentage: {
    fontSize: 52,
    fontWeight: "900",
    color: "#10b981",
  },
  scoreGrade: {
    fontSize: 18,
    color: "#065f46",
    fontWeight: "700",
    marginTop: 4,
  },
  resultsDetails: {
    width: "100%",
    backgroundColor: "#f9fafb",
    padding: 20,
    borderRadius: 12,
    marginBottom: 28,
  },
  resultDetailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  resultDetailLabel: {
    fontSize: 15,
    color: "#6b7280",
    fontWeight: "600",
  },
  resultDetailValue: {
    fontSize: 16,
    color: "#064e3b",
    fontWeight: "700",
  },
  resultsActions: {
    width: "100%",
    gap: 12,
  },
  retryButton: {
    backgroundColor: "#10b981",
    paddingVertical: 16,
    borderRadius: 10,
    alignItems: "center",
  },
  retryButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  menuButtonSecondary: {
    backgroundColor: "#fff",
    paddingVertical: 16,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#10b981",
  },
  menuButtonSecondaryText: {
    color: "#10b981",
    fontSize: 16,
    fontWeight: "700",
  },
  changeSubjectButton: {
    backgroundColor: "#fff",
    paddingVertical: 16,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#3b82f6",
  },
  changeSubjectButtonText: {
    color: "#3b82f6",
    fontSize: 16,
    fontWeight: "700",
  },
});