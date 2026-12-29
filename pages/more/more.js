const heroService = require('../../utils/heroService');

const READING_NOTES = [
  {
    title: '三十六与七十二从何而来',
    content: '天罡三十六星、地煞七十二星源自传统星宿与道教神系观念。小说第四十二回写宋公明遇九天玄女，得授三卷天书；第七十一回又以石碣天文排定一百零八位座次，把人物秩序与天命叙事连在一起。'
  },
  {
    title: '绰号为人物立传',
    content: '水浒人物的绰号往往比姓名先被读者记住：或以体貌得名，如“青面兽”杨志；或以兵器得名，如“双鞭”呼延灼；或以性情、本事得名，如“霹雳火”秦明、“神行太保”戴宗。一个绰号，常常就是半篇人物小传。'
  },
  {
    title: '不同版本，回目与细节有别',
    content: '《水浒传》常见有七十回本、一百回本与一百二十回本等版本，部分人物归宿与征伐情节详略不一。本图鉴用于入门浏览与检索，若作文史研究或教学引用，建议对照所用原著版本的具体回目。'
  }
];

Page({
  data: {
    readingNotes: READING_NOTES.map(function (note, index) {
      return { id: index, label: ['其一', '其二', '其三'][index], title: note.title };
    })
  },

  openAllHeroes() {
    wx.navigateTo({
      url: '/pages/list/list?preset=all&title=' + encodeURIComponent('全部一百单八将')
    });
  },

  openPowerRank() {
    wx.navigateTo({
      url: '/pages/list/list?preset=rank&title=' + encodeURIComponent('武力参考榜')
    });
  },

  openQuizPage() {
    wx.navigateTo({ url: '/pages/quiz/quiz' });
  },

  openRandomHero() {
    heroService.ensureHeroesLoaded().then(function () {
      const heroes = heroService.getAllHeroes();
      const randomHero = heroes[Math.floor(Math.random() * heroes.length)];
      if (randomHero) {
        wx.navigateTo({ url: '/pages/detail/detail?id=' + randomHero.id });
      }
    }).catch(function () {
      wx.showToast({ title: '人物数据加载失败，请稍后重试', icon: 'none' });
    });
  },

  openReadingNote(event) {
    const noteIndex = Number(event.currentTarget.dataset.id);
    const note = READING_NOTES[noteIndex];
    if (!note) return;

    wx.showModal({
      title: note.title,
      content: note.content,
      showCancel: false,
      confirmText: '读罢'
    });
  },

  onShareAppMessage() {
    return {
      title: '梁山好汉图鉴｜读其生平，观其座次',
      path: '/pages/index/index',
      imageUrl: '/images/banner_1.jpg'
    };
  },

  onShareTimeline() {
    return {
      title: '梁山好汉图鉴｜一百零八将人物小传',
      query: '',
      imageUrl: '/images/banner_1.jpg'
    };
  }
});
