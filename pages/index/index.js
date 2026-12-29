const heroService = require('../../utils/heroService');
const createRewardedAdSession = require('../../utils/adService').createRewardedAdSession;

const FILTER_AD_UNIT_ID = 'adunit-rewarded-detail';
const FEATURED_BATCH_SIZE = 6;

const BANNER_ITEMS = [
  {
    image: '/images/banner_1.jpg',
    title: '水泊聚义',
    description: '八百里梁山泊，一百零八位头领各归其位。'
  },
  {
    image: '/images/banner_2.jpg',
    title: '景阳冈打虎',
    description: '三碗不过冈，武松赤手伏虎，威名镇阳谷。'
  },
  {
    image: '/images/banner_3.jpg',
    title: '英雄聚首',
    description: '或因官逼民反，或为意气相投，皆上梁山。'
  },
  {
    image: '/images/banner_4.jpg',
    title: '替天行道',
    description: '一面杏黄旗，写尽聚义厅里的豪情与无奈。'
  }
];

const QUICK_CATEGORIES = [
  { preset: 'cavalry', numeral: '壹', name: '马军', note: '驰骋征伐' },
  { preset: 'infantry', numeral: '贰', name: '步军', note: '临阵搏杀' },
  { preset: 'navy', numeral: '叁', name: '水军', note: '纵横水泊' },
  { preset: 'strategist', numeral: '肆', name: '文臣谋士', note: '运筹帷幄' },
  { preset: 'female', numeral: '伍', name: '巾帼女将', note: '不让须眉' },
  { preset: 'peaceful', numeral: '陆', name: '归隐善终', note: '急流勇退' },
  { preset: 'battle', numeral: '柒', name: '战死沙场', note: '马革裹尸' },
  { preset: 'intel', numeral: '捌', name: '江湖耳目', note: '打探声息' }
];

const FILTER_TAB_ITEMS = [
  { key: 'power', label: '按武力' },
  { key: 'fate', label: '按归宿' },
  { key: 'role', label: '按职司' }
];

const POWER_FILTER_PRESETS = [
  { preset: 'power_95', label: '精锐骁勇', range: '武力 95–100' },
  { preset: 'power_90', label: '一流好手', range: '武力 90–94' },
  { preset: 'power_85', label: '稳健干将', range: '武力 85–89' },
  { preset: 'power_80', label: '中坚头领', range: '武力 80–84' }
];

const FATE_FILTER_PRESETS = [
  { preset: 'fate_peaceful', label: '归隐善终', range: '辞官、隐居或返乡' },
  { preset: 'fate_battle', label: '战死沙场', range: '阵亡或殉国' },
  { preset: 'fate_poison', label: '遭毒酒所害', range: '含鸩酒殒命' },
  { preset: 'fate_self', label: '自尽殉义', range: '自缢或自刎' }
];

const ROLE_FILTER_PRESETS = [
  { preset: 'role_horse', label: '马军', range: '骑兵主力' },
  { preset: 'role_foot', label: '步军', range: '步战头领' },
  { preset: 'role_water', label: '水军', range: '水泊战船' },
  { preset: 'role_civil', label: '文职杂艺', range: '钱粮、医护、技艺' }
];

function attachPresetCount(options) {
  return options.map(function (item) {
    return Object.assign({}, item, {
      count: heroService.countHeroesByPreset(item.preset)
    });
  });
}

Page({
  data: {
    banners: BANNER_ITEMS,
    currentBannerIndex: 0,
    bannerProgressText: '01 / 04',
    quickCategories: QUICK_CATEGORIES,
    featuredHeroes: [],
    activeFilterTab: 'power',
    filterTabs: FILTER_TAB_ITEMS,
    powerOptions: attachPresetCount(POWER_FILTER_PRESETS),
    fateOptions: attachPresetCount(FATE_FILTER_PRESETS),
    roleOptions: attachPresetCount(ROLE_FILTER_PRESETS),
    filterUnlocked: false,
    dataReady: false,
    heroLoadFailed: false
  },

  onLoad() {
    const storedUnlockState = Boolean(wx.getStorageSync('advancedFilterUnlocked'));
    this.featuredBatchOffset = 0;
    this.pendingListTarget = null;
    this.filterAdSession = createRewardedAdSession(FILTER_AD_UNIT_ID);
    this.heroLoading = false;

    this.setData({
      filterUnlocked: storedUnlockState || heroService.isVipUser()
    });
    this.loadRemoteHeroes();
  },

  onShow() {
    if (!this.data.filterUnlocked && heroService.isVipUser()) {
      this.setData({ filterUnlocked: true });
    }
    if (!this.data.dataReady && !this.heroLoading && heroService.getAllHeroes().length === 0) {
      this.loadRemoteHeroes();
    }
  },

  loadRemoteHeroes() {
    this.heroLoading = true;
    this.setData({ heroLoadFailed: false });
    heroService.ensureHeroesLoaded()
      .then(() => {
        this.heroLoading = false;
        this.setData({
          featuredHeroes: heroService.getFeaturedHeroes(0, FEATURED_BATCH_SIZE),
          powerOptions: attachPresetCount(POWER_FILTER_PRESETS),
          fateOptions: attachPresetCount(FATE_FILTER_PRESETS),
          roleOptions: attachPresetCount(ROLE_FILTER_PRESETS),
          dataReady: true,
          heroLoadFailed: false
        });
      })
      .catch(() => {
        this.heroLoading = false;
        this.setData({ heroLoadFailed: true });
      });
  },

  onUnload() {
    if (this.filterAdSession) {
      this.filterAdSession.destroy();
      this.filterAdSession = null;
    }
  },

  handleBannerChange(event) {
    const currentIndex = Number(event.detail.current) || 0;
    const currentLabel = ('0' + (currentIndex + 1)).slice(-2);
    const totalLabel = ('0' + this.data.banners.length).slice(-2);

    this.setData({
      currentBannerIndex: currentIndex,
      bannerProgressText: currentLabel + ' / ' + totalLabel
    });
  },

  openSearchPage() {
    wx.navigateTo({ url: '/pages/search/search' });
  },

  openHeroDetail(event) {
    const heroId = event.currentTarget.dataset.id;
    if (!heroId) return;
    wx.navigateTo({ url: '/pages/detail/detail?id=' + heroId });
  },

  openRandomHero() {
    const openFromLoaded = () => {
      const heroes = heroService.getAllHeroes();
      const randomHero = heroes[Math.floor(Math.random() * heroes.length)];
      if (randomHero) {
        wx.navigateTo({ url: '/pages/detail/detail?id=' + randomHero.id });
      }
    };
    if (heroService.getAllHeroes().length) {
      openFromLoaded();
    } else {
      heroService.ensureHeroesLoaded().then(openFromLoaded).catch(function () {});
    }
  },

  /** 每次顺序后移一批，并首尾循环，比“只随机打开单人”更符合“换一批”的预期。 */
  refreshFeaturedHeroes() {
    const allCount = heroService.getAllHeroes().length;
    if (!allCount) return;
    const nextOffset = this.featuredBatchOffset + FEATURED_BATCH_SIZE;
    this.featuredBatchOffset = nextOffset % allCount;
    this.setData({
      featuredHeroes: heroService.getFeaturedHeroes(this.featuredBatchOffset, FEATURED_BATCH_SIZE)
    });
  },

  openQuickCategory(event) {
    const dataset = event.currentTarget.dataset;
    this.openPresetList(dataset.preset, dataset.title);
  },

  openPresetList(presetKey, customTitle) {
    const title = customTitle || heroService.getPresetTitle(presetKey);
    wx.navigateTo({
      url: '/pages/list/list?preset=' + encodeURIComponent(presetKey) + '&title=' + encodeURIComponent(title)
    });
  },

  openAllHeroes() {
    this.openPresetList('all', '全部一百单八将');
  },

  openTiangangTab() {
    wx.switchTab({ url: '/pages/tiangang/tiangang' });
  },

  openDishaTab() {
    wx.switchTab({ url: '/pages/disha/disha' });
  },

  openQuizPage() {
    wx.navigateTo({ url: '/pages/quiz/quiz' });
  },

  toggleFilterPanel(event) {
    const tabKey = event.currentTarget.dataset.tab;
    const nextTab = this.data.activeFilterTab === tabKey ? '' : tabKey;
    this.setData({ activeFilterTab: nextTab });
  },

  handleFilterOptionTap(event) {
    const dataset = event.currentTarget.dataset;
    const target = { preset: dataset.preset, title: dataset.title };

    if (this.data.filterUnlocked || dataset.locked === false) {
      this.openPresetList(target.preset, target.title);
      return;
    }

    this.pendingListTarget = target;
    this.promptAdvancedFilterUnlock();
  },

  promptAdvancedFilterUnlock() {
    wx.showModal({
      title: '解锁高级筛选',
      content: '完整观看一段视频后，即可使用武力、归宿与职司筛选。',
      confirmText: '观看视频',
      cancelText: '暂不',
      success: (result) => {
        if (result.confirm) {
          this.playFilterUnlockAd();
        } else {
          this.pendingListTarget = null;
        }
      }
    });
  },

  playFilterUnlockAd() {
    if (!this.filterAdSession) {
      this.filterAdSession = createRewardedAdSession(FILTER_AD_UNIT_ID);
    }

    this.filterAdSession.show((isEnded, error) => {
      if (isEnded) {
        this.markAdvancedFilterUnlocked();
        this.openPendingFilterList();
        return;
      }

      if (error) {
        // 开发者工具或未开通广告位时，不伪装“加载成功”，而是明确提供本次直接体验选项。
        wx.showModal({
          title: '视频广告暂不可用',
          content: '当前环境未能加载激励视频，可直接开放本次筛选。',
          confirmText: '直接筛选',
          cancelText: '取消',
          success: (modalResult) => {
            if (modalResult.confirm) {
              this.markAdvancedFilterUnlocked();
              this.openPendingFilterList();
            }
          }
        });
        return;
      }

      wx.showToast({ title: '未完整观看，暂未解锁', icon: 'none' });
    });
  },

  markAdvancedFilterUnlocked() {
    wx.setStorageSync('advancedFilterUnlocked', true);
    this.setData({ filterUnlocked: true });
  },

  openPendingFilterList() {
    if (this.pendingListTarget) {
      const target = this.pendingListTarget;
      this.pendingListTarget = null;
      this.openPresetList(target.preset, target.title);
    }
  },

  onShareAppMessage() {
    return {
      title: '梁山好汉图鉴｜一百零八将座次与人物小传',
      path: '/pages/index/index',
      imageUrl: '/images/banner_1.jpg'
    };
  },

  onShareTimeline() {
    return {
      title: '梁山好汉图鉴｜一百零八将座次与人物小传',
      query: '',
      imageUrl: '/images/banner_1.jpg'
    };
  }
});
