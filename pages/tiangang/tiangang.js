const heroService = require('../../utils/heroService');

const PAGE_SIZE = 20;

Page({
  data: {
    heroes: [],
    currentPage: 1,
    totalPages: 0,
    totalCount: 0,
    pageNumbers: [],
    loading: true,
    loadFailed: false,
    errorText: ''
  },

  onLoad() {
    this.loadHeroes();
  },

  loadHeroes() {
    this.setData({ loading: true, loadFailed: false, errorText: '' });
    heroService.ensureHeroesLoaded()
      .then(() => {
        this.allHeroes = heroService.getHeroesByGroup('tian');
        this.renderPage(1);
      })
      .catch((error) => {
        this.setData({
          loading: false,
          loadFailed: true,
          errorText: (error && error.message) || '天罡人物加载失败'
        });
      });
  },

  renderPage(page) {
    const paged = heroService.paginateList(this.allHeroes || [], page, PAGE_SIZE);
    this.setData({
      heroes: paged.rows,
      currentPage: paged.currentPage,
      totalCount: paged.totalCount,
      totalPages: paged.totalPages,
      pageNumbers: paged.pageNumbers,
      loading: false
    });
  },

  goToPage(event) {
    const targetPage = Number(event.currentTarget.dataset.page);
    if (!targetPage || targetPage === this.data.currentPage) return;
    if (targetPage < 1 || targetPage > this.data.totalPages) return;
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
    this.renderPage(targetPage);
  },

  openHeroDetail(event) {
    const heroId = event.currentTarget.dataset.id;
    if (!heroId) return;
    wx.navigateTo({ url: '/pages/detail/detail?id=' + heroId });
  }
});
