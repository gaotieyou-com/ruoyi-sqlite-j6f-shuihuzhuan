const heroService = require('../../utils/heroService');

const RECENT_SEARCH_STORAGE_KEY = 'recentSearches';
const MAX_RECENT_SEARCH_COUNT = 10;
const PAGE_SIZE = 20;
const INPUT_DEBOUNCE_MS = 300;

Page({
  data: {
    searchKeyword: '',
    searchResults: [],
    hasSearchKeyword: false,
    recentKeywords: [],
    hotKeywords: ['宋江', '武松', '林冲', '鲁智深', '吴用', '花和尚', '天魁星', '戒刀'],
    currentPage: 1,
    totalPages: 0,
    totalCount: 0,
    pageNumbers: [],
    loading: false,
    loadFailed: false,
    errorText: ''
  },

  onLoad() {
    const storedKeywords = wx.getStorageSync(RECENT_SEARCH_STORAGE_KEY);
    this.searchSeq = 0;
    this.debounceTimer = null;
    this.setData({
      recentKeywords: Array.isArray(storedKeywords) ? storedKeywords.slice(0, MAX_RECENT_SEARCH_COUNT) : []
    });
  },

  onUnload() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  },

  handleSearchInput(event) {
    const inputValue = event.detail.value || '';
    const trimmed = inputValue.trim();
    this.setData({
      searchKeyword: inputValue,
      hasSearchKeyword: Boolean(trimmed)
    });

    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (!trimmed) {
      this.searchSeq += 1;
      this.resetResults();
      return;
    }

    this.debounceTimer = setTimeout(() => {
      this.performSearch(trimmed, 1, false);
    }, INPUT_DEBOUNCE_MS);
  },

  handleSearchConfirm(event) {
    const keyword = ((event.detail && event.detail.value) || this.data.searchKeyword || '').trim();
    if (!keyword) {
      wx.showToast({ title: '请输入姓名或绰号', icon: 'none' });
      return;
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.saveRecentKeyword(keyword);
    this.setData({ searchKeyword: keyword, hasSearchKeyword: true });
    this.performSearch(keyword, 1, false);
  },

  applyKeywordSearch(event) {
    const keyword = event.currentTarget.dataset.keyword;
    if (!keyword) return;

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.saveRecentKeyword(keyword);
    this.setData({
      searchKeyword: keyword,
      hasSearchKeyword: true
    });
    this.performSearch(keyword, 1, false);
  },

  performSearch(keyword, page, resetScroll) {
    const query = String(keyword || '').trim();
    if (!query) {
      this.resetResults();
      return;
    }

    const seq = ++this.searchSeq;
    this.setData({ loading: true, loadFailed: false, errorText: '' });

    heroService.fetchHeroesPage({ page: page || 1, limit: PAGE_SIZE, keyword: query })
      .then((result) => {
        if (seq !== this.searchSeq) return;
        const currentPage = result.totalPages
          ? Math.min(Number(page) || 1, result.totalPages)
          : 1;
        this.setData({
          searchResults: result.rows,
          totalCount: result.total,
          totalPages: result.totalPages,
          currentPage: currentPage,
          pageNumbers: heroService.buildPageNumbers(currentPage, result.totalPages),
          loading: false,
          loadFailed: false
        });
        if (resetScroll) {
          wx.pageScrollTo({ scrollTop: 0, duration: 200 });
        }
      })
      .catch((error) => {
        if (seq !== this.searchSeq) return;
        this.setData({
          loading: false,
          loadFailed: true,
          searchResults: [],
          totalCount: 0,
          totalPages: 0,
          pageNumbers: [],
          errorText: (error && error.message) || '检索失败，请稍后重试'
        });
      });
  },

  goToPage(event) {
    const targetPage = Number(event.currentTarget.dataset.page);
    if (!targetPage || targetPage === this.data.currentPage) return;
    if (targetPage < 1 || (this.data.totalPages && targetPage > this.data.totalPages)) return;
    this.performSearch(this.data.searchKeyword, targetPage, true);
  },

  retrySearch() {
    this.performSearch(this.data.searchKeyword, this.data.currentPage || 1, false);
  },

  resetResults() {
    this.setData({
      searchResults: [],
      totalCount: 0,
      totalPages: 0,
      currentPage: 1,
      pageNumbers: [],
      loading: false,
      loadFailed: false,
      errorText: ''
    });
  },

  clearSearchKeyword() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.searchSeq += 1;
    this.setData({
      searchKeyword: '',
      hasSearchKeyword: false
    });
    this.resetResults();
  },

  saveRecentKeyword(keyword) {
    // 先去除重复项，再放到首位并截断，保证最多保留十条最新搜索。
    const nextKeywords = [keyword]
      .concat(this.data.recentKeywords.filter(function (item) { return item !== keyword; }))
      .slice(0, MAX_RECENT_SEARCH_COUNT);

    wx.setStorageSync(RECENT_SEARCH_STORAGE_KEY, nextKeywords);
    this.setData({ recentKeywords: nextKeywords });
  },

  clearRecentKeywords() {
    wx.removeStorageSync(RECENT_SEARCH_STORAGE_KEY);
    this.setData({ recentKeywords: [] });
  },

  openHeroDetail(event) {
    const heroId = event.currentTarget.dataset.id;
    if (!heroId) return;
    wx.navigateTo({ url: '/pages/detail/detail?id=' + heroId });
  },

  handleCancelTap() {
    wx.navigateBack({
      fail: function () {
        wx.switchTab({ url: '/pages/index/index' });
      }
    });
  }
});
