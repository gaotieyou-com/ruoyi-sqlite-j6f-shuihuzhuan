const heroService = require('../../utils/heroService');

const PAGE_SIZE = 20;

/** 兼容旧入口传入的 type 参数，避免历史分享卡片或外部跳转失效。 */
function resolvePresetFromOptions(options) {
  if (options.preset) return options.preset;
  if (options.type === 'tian') return 'tian';
  if (options.type === 'di') return 'di';
  if (options.type === 'rank') return 'rank';
  return 'all';
}

function decodeTitleSafely(rawTitle) {
  if (!rawTitle) return '';
  try {
    return decodeURIComponent(rawTitle);
  } catch (error) {
    return rawTitle;
  }
}

function sortHeroList(heroes, sortMode) {
  const sortedList = heroes.slice();
  if (sortMode === 'power') {
    return sortedList.sort(function (first, second) {
      return second.power - first.power || first.seat - second.seat;
    });
  }
  return sortedList.sort(function (first, second) { return first.seat - second.seat; });
}

Page({
  data: {
    title: '全部一百单八将',
    heroes: [],
    sortMode: 'seat',
    currentPage: 1,
    pageSize: PAGE_SIZE,
    totalCount: 0,
    totalPages: 0,
    pageNumbers: [],
    loading: true,
    loadFailed: false,
    errorText: ''
  },

  onLoad(options) {
    this.currentPreset = resolvePresetFromOptions(options || {});
    const customTitle = decodeTitleSafely(options.title);
    const resolvedTitle = customTitle || heroService.getPresetTitle(this.currentPreset);
    const initialSortMode = this.currentPreset === 'rank' ? 'power' : 'seat';

    this.baseHeroes = [];
    this.setData({
      title: resolvedTitle,
      sortMode: initialSortMode
    });
    wx.setNavigationBarTitle({ title: resolvedTitle.slice(0, 12) });

    // 默认完整名录且按座次排序时直接走接口 page/limit 分页；筛选或武力排序时拉全接口数据后分页。
    if (this.isServerPaginated(initialSortMode)) {
      this.loadServerPage(1);
    } else {
      this.loadAllForLocalPagination(1);
    }
  },

  isServerPaginated(sortMode) {
    return this.currentPreset === 'all' && (sortMode || this.data.sortMode) === 'seat';
  },

  loadServerPage(page) {
    const targetPage = Math.max(1, Number(page) || 1);
    this.setData({ loading: true, loadFailed: false, errorText: '' });

    heroService.fetchHeroesPage({ page: targetPage, limit: PAGE_SIZE })
      .then((result) => {
        const currentPage = result.totalPages ? Math.min(targetPage, result.totalPages) : 1;
        this.setData({
          heroes: result.rows,
          currentPage: currentPage,
          totalCount: result.total,
          totalPages: result.totalPages,
          pageNumbers: heroService.buildPageNumbers(currentPage, result.totalPages),
          loading: false
        });
      })
      .catch((error) => this.handleLoadError(error));
  },

  loadAllForLocalPagination(page) {
    this.setData({ loading: true, loadFailed: false, errorText: '' });

    heroService.ensureHeroesLoaded()
      .then(() => {
        const presetHeroes = heroService.getHeroesByPreset(this.currentPreset);
        this.baseHeroes = sortHeroList(presetHeroes, this.data.sortMode);
        this.renderLocalPage(page);
      })
      .catch((error) => this.handleLoadError(error));
  },

  renderLocalPage(page) {
    const paged = heroService.paginateList(this.baseHeroes || [], page, PAGE_SIZE);
    this.setData({
      heroes: paged.rows,
      currentPage: paged.currentPage,
      totalCount: paged.totalCount,
      totalPages: paged.totalPages,
      pageNumbers: paged.pageNumbers,
      loading: false
    });
  },

  handleLoadError(error) {
    this.setData({
      loading: false,
      loadFailed: true,
      heroes: [],
      totalCount: 0,
      totalPages: 0,
      pageNumbers: [],
      errorText: (error && error.message) || '人物数据加载失败，请稍后重试'
    });
  },

  retryLoad() {
    if (this.isServerPaginated()) {
      this.loadServerPage(this.data.currentPage || 1);
    } else {
      this.loadAllForLocalPagination(this.data.currentPage || 1);
    }
  },

  goToPage(event) {
    const targetPage = Number(event.currentTarget.dataset.page);
    if (!targetPage || targetPage === this.data.currentPage) return;
    if (targetPage < 1 || (this.data.totalPages && targetPage > this.data.totalPages)) return;

    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
    if (this.isServerPaginated()) {
      this.loadServerPage(targetPage);
    } else {
      this.renderLocalPage(targetPage);
    }
  },

  changeSortMode(event) {
    const nextMode = event.currentTarget.dataset.mode;
    if (!nextMode || nextMode === this.data.sortMode) return;

    this.setData({ sortMode: nextMode });
    if (this.isServerPaginated(nextMode)) {
      this.loadServerPage(1);
      return;
    }
    if (heroService.getAllHeroes().length) {
      this.baseHeroes = sortHeroList(heroService.getHeroesByPreset(this.currentPreset), nextMode);
      this.renderLocalPage(1);
    } else {
      this.loadAllForLocalPagination(1);
    }
  },

  openHeroDetail(event) {
    const heroId = event.currentTarget.dataset.id;
    if (!heroId) return;
    wx.navigateTo({ url: '/pages/detail/detail?id=' + heroId });
  }
});
