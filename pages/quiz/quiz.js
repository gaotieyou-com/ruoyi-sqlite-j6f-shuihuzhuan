const QUIZ_QUESTION_BANK = require('../../data/quizQuestions');

const QUESTIONS_PER_ROUND = 8;
const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

/** Fisher-Yates 洗牌，保证每轮抽题与选项展示顺序不被固定。 */
function shuffleArray(sourceArray) {
  const result = sourceArray.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    const tempItem = result[index];
    result[index] = result[randomIndex];
    result[randomIndex] = tempItem;
  }
  return result;
}

function buildOptionViews(question, selectedIndex) {
  return question.options.map(function (optionText, index) {
    let stateClass = '';
    if (selectedIndex !== -1) {
      if (index === question.answer) {
        stateClass = 'correct';
      } else if (index === selectedIndex) {
        stateClass = 'wrong';
      }
    }

    return {
      text: optionText,
      letter: OPTION_LETTERS[index] || String(index + 1),
      stateClass: stateClass
    };
  });
}

function getResultLevel(score, total) {
  const ratio = score / total;
  if (ratio >= 0.85) {
    return {
      levelSeal: '上',
      levelText: '水浒通',
      levelDesc: '人物星号与经典回目皆已熟稔，梁山上下，少有能瞒过你。'
    };
  }
  if (ratio >= 0.6) {
    return {
      levelSeal: '中',
      levelText: '熟读群英',
      levelDesc: '主要人物与情节已掌握大半，再细读几回原著会更通透。'
    };
  }
  return {
    levelSeal: '初',
    levelText: '初识梁山',
    levelDesc: '不妨先到人物图鉴里翻翻小传，再来挑战一次。'
  };
}

Page({
  data: {
    currentIndex: 0,
    totalQuestions: 0,
    score: 0,
    progress: 0,
    selectedIndex: -1,
    isCorrect: false,
    showExplanation: false,
    isLastQuestion: false,
    showResult: false,
    questionView: {
      question: '',
      options: []
    },
    explanation: '',
    levelSeal: '',
    levelText: '',
    levelDesc: ''
  },

  onLoad() {
    this.startNewRound();
  },

  startNewRound() {
    this.questions = shuffleArray(QUIZ_QUESTION_BANK).slice(0, QUESTIONS_PER_ROUND);
    const firstQuestion = this.questions[0];

    this.setData({
      currentIndex: 0,
      totalQuestions: this.questions.length,
      score: 0,
      progress: 0,
      selectedIndex: -1,
      isCorrect: false,
      showExplanation: false,
      isLastQuestion: this.questions.length === 1,
      showResult: false,
      questionView: {
        question: firstQuestion.question,
        options: buildOptionViews(firstQuestion, -1)
      },
      explanation: firstQuestion.explanation
    });
  },

  handleOptionTap(event) {
    if (this.data.selectedIndex !== -1) return;

    const optionIndex = Number(event.currentTarget.dataset.index);
    const currentQuestion = this.questions[this.data.currentIndex];
    const isCorrect = optionIndex === currentQuestion.answer;
    const nextScore = this.data.score + (isCorrect ? 1 : 0);
    const nextProgress = Math.round(((this.data.currentIndex + 1) / this.data.totalQuestions) * 100);

    this.setData({
      selectedIndex: optionIndex,
      isCorrect: isCorrect,
      score: nextScore,
      progress: nextProgress,
      showExplanation: true,
      isLastQuestion: this.data.currentIndex === this.data.totalQuestions - 1,
      'questionView.options': buildOptionViews(currentQuestion, optionIndex)
    });
  },

  handleNextQuestion() {
    if (this.data.selectedIndex === -1) return;

    const nextIndex = this.data.currentIndex + 1;
    if (nextIndex >= this.data.totalQuestions) {
      this.finishQuiz();
      return;
    }

    const nextQuestion = this.questions[nextIndex];
    this.setData({
      currentIndex: nextIndex,
      selectedIndex: -1,
      isCorrect: false,
      showExplanation: false,
      isLastQuestion: nextIndex === this.data.totalQuestions - 1,
      progress: Math.round((nextIndex / this.data.totalQuestions) * 100),
      questionView: {
        question: nextQuestion.question,
        options: buildOptionViews(nextQuestion, -1)
      },
      explanation: nextQuestion.explanation
    });
  },

  finishQuiz() {
    const levelInfo = getResultLevel(this.data.score, this.data.totalQuestions);
    this.setData({
      progress: 100,
      showResult: true,
      levelSeal: levelInfo.levelSeal,
      levelText: levelInfo.levelText,
      levelDesc: levelInfo.levelDesc
    });
  },

  handleRetryTap() {
    this.startNewRound();
  },

  handleBackTap() {
    wx.navigateBack({
      fail: function () {
        wx.switchTab({ url: '/pages/index/index' });
      }
    });
  },

  onShareAppMessage() {
    return {
      title: '水浒常识小试｜我答对了 ' + this.data.score + ' / ' + this.data.totalQuestions + ' 题',
      path: '/pages/quiz/quiz'
    };
  }
});
