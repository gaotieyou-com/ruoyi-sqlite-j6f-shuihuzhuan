const heroService = require('../../utils/heroService');
const createRewardedAdSession = require('../../utils/adService').createRewardedAdSession;

const DETAIL_AD_UNIT_ID = 'adunit-rewarded-detail';

/**
 * 放大页面下方 Banner 广告位 ID。
 * 留空时展示广告位占位框，便于开发预览；填入微信公众平台真实 Banner 广告位 ID（adunit-xxxx）后自动展示广告。
 */
const DETAIL_BANNER_AD_UNIT_ID = '';

function safeDecode(value) {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch (error) {
    return value;
  }
}

Page({
  data: {
    hero: null,
    loading: true,
    loadFailed: false,
    loadError: false,
    errorText: '',
    displayImage: '',
    imageFallbackUsed: false,
    showImagePreview: false,
    scaleValue: 1,
    scalePercent: 100,
    bannerAdUnitId: DETAIL_BANNER_AD_UNIT_ID,
    bannerAdFailed: false,
    relatedHeroes: [],
    showRelatedHeroes: false,
    relatedUnlocked: false,
    isVip: false
  },

  onLoad(options) {
    this.pageOptions = options || {};
    this.currentScale = 1;
    this.lastPreviewTapTime = 0;
    this.rewardAdSession = createRewardedAdSession(DETAIL_AD_UNIT_ID);
    this.loadHeroFromApi();
  },

  onUnload() {
    if (this.rewardAdSession) {
      this.rewardAdSession.destroy();
      this.rewardAdSession = null;
    }
  },

  loadHeroFromApi() {
    this.setData({ loading: true, loadFailed: false, loadError: false, errorText: '' });

    heroService.ensureHeroesLoaded()
      .then(() => {
        const hero = this.findHeroFromOptions(this.pageOptions);
        if (!hero) {
          this.setData({
            loading: false,
            hero: null,
            loadFailed: true,
            loadError: false,
            showImagePreview: false
          });
          return;
        }
        this.applyHero(hero);
      })
      .catch((error) => {
        this.setData({
          loading: false,
          hero: null,
          loadFailed: true,
          loadError: true,
          showImagePreview: false,
          errorText: (error && error.message) || '人物接口加载失败，请检查网络后重试'
        });
      });
  },

  retryLoadHero() {
    this.loadHeroFromApi();
  },

  findHeroFromOptions(options) {
    if (options.id) {
      const heroById = heroService.getHeroById(options.id);
      if (heroById) return heroById;
    }

    const heroName = safeDecode(options.name);
    if (!heroName) return null;
    return heroService.getAllHeroes().find(function (item) {
      return item.name === heroName;
    }) || null;
  },

  applyHero(hero) {
    this.currentScale = 1;
    this.lastPreviewTapTime = 0;
    const isVip = heroService.isVipUser();
    this.setData({
      hero: hero,
      loading: false,
      loadFailed: false,
      loadError: false,
      errorText: '',
      displayImage: hero.detailImage || hero.localAvatar,
      imageFallbackUsed: false,
      showImagePreview: false,
      scaleValue: 1,
      scalePercent: 100,
      bannerAdFailed: false,
      isVip: isVip,
      showRelatedHeroes: false,
      relatedUnlocked: isVip,
      relatedHeroes: this.findRelatedHeroes(hero)
    });
    wx.setNavigationBarTitle({ title: hero.name + ' · ' + hero.nickname });
  },

  /** 优先推荐同职司、不同名的其他头领；不足三人时再用同阵营人物补足。 */
  findRelatedHeroes(currentHero) {
    const allHeroes = heroService.getAllHeroes();
    const sameRoleHeroes = allHeroes.filter(function (hero) {
      return hero.id !== currentHero.id && hero.role === currentHero.role;
    });
    const sameGroupHeroes = allHeroes.filter(function (hero) {
      return hero.id !== currentHero.id
        && hero.category === currentHero.category
        && sameRoleHeroes.indexOf(hero) === -1;
    });

    return sameRoleHeroes.concat(sameGroupHeroes).slice(0, 3);
  },

  /** 详情“图片”远程图加载失败时回退到本地座次画像，避免空白图。 */
  handleDetailImageError() {
    const hero = this.data.hero;
    if (!hero || this.data.imageFallbackUsed) return;
    this.setData({
      displayImage: hero.localAvatar,
      imageFallbackUsed: true
    });
  },

  openImagePreview() {
    if (!this.data.hero) return;
    this.currentScale = 1;
    this.setData({
      showImagePreview: true,
      scaleValue: 1,
      scalePercent: 100,
      bannerAdFailed: false
    });
  },

  closeImagePreview() {
    this.setData({
      showImagePreview: false,
      scaleValue: 1,
      scalePercent: 100
    });
    this.currentScale = 1;
  },

  handleImageScale(event) {
    const scale = event.detail && Number(event.detail.scale);
    if (!scale) return;
    this.currentScale = scale;
    const percent = Math.round(scale * 100);
    if (percent !== this.data.scalePercent) {
      this.setData({ scalePercent: percent });
    }
  },

  setPreviewScale(targetScale) {
    const clamped = Math.min(5, Math.max(1, Number(targetScale) || 1));
    this.currentScale = clamped;
    const scalePercent = Math.round(clamped * 100);

    if (this.data.scaleValue === clamped) {
      const intermediate = clamped >= 5 ? clamped - 0.001 : clamped + 0.001;
      this.setData({ scaleValue: intermediate }, () => {
        this.setData({ scaleValue: clamped, scalePercent: scalePercent });
      });
    } else {
      this.setData({ scaleValue: clamped, scalePercent: scalePercent });
    }
  },

  zoomIn() {
    this.setPreviewScale(Math.min(5, this.currentScale + 0.5));
  },

  zoomOut() {
    this.setPreviewScale(Math.max(1, this.currentScale - 0.5));
  },

  resetImageScale() {
    this.setPreviewScale(1);
  },

  handlePreviewImageTap() {
    const now = Date.now();
    if (this.lastPreviewTapTime && now - this.lastPreviewTapTime < 300) {
      this.lastPreviewTapTime = 0;
      if (this.currentScale > 1.2) {
        this.resetImageScale();
      } else {
        this.setPreviewScale(2.5);
      }
      return;
    }
    this.lastPreviewTapTime = now;
  },

  handleBannerAdLoad() {
    this.setData({ bannerAdFailed: false });
  },

  handleBannerAdError() {
    this.setData({ bannerAdFailed: true });
  },

  noop() {},

  handleRelatedSectionTap() {
    if (this.data.showRelatedHeroes) {
      this.setData({ showRelatedHeroes: false });
      return;
    }

    if (this.data.relatedUnlocked || this.data.isVip) {
      this.setData({ showRelatedHeroes: true });
      return;
    }

    this.promptRelatedUnlock();
  },

  promptRelatedUnlock() {
    wx.showModal({
      title: '展开同卷相关人物',
      content: '完整观看一段视频后，可查看与该人物职司、阵营相近的三位头领。',
      confirmText: '观看视频',
      cancelText: '暂不',
      success: (result) => {
        if (result.confirm) {
          this.playRelatedUnlockAd();
        }
      }
    });
  },

  playRelatedUnlockAd() {
    if (!this.rewardAdSession) {
      this.rewardAdSession = createRewardedAdSession(DETAIL_AD_UNIT_ID);
    }

    this.rewardAdSession.show((isEnded, error) => {
      if (isEnded) {
        this.setData({ relatedUnlocked: true, showRelatedHeroes: true });
        wx.showToast({ title: '已展开', icon: 'success' });
        return;
      }

      if (error) {
        wx.showModal({
          title: '视频广告暂不可用',
          content: '当前环境未能加载激励视频，可直接展开相关人物。',
          confirmText: '直接查看',
          cancelText: '取消',
          success: (modalResult) => {
            if (modalResult.confirm) {
              this.setData({ relatedUnlocked: true, showRelatedHeroes: true });
            }
          }
        });
        return;
      }

      wx.showToast({ title: '未完整观看，暂未展开', icon: 'none' });
    });
  },

  openRelatedHero(event) {
    const targetHero = heroService.getHeroById(event.currentTarget.dataset.id);
    if (!targetHero) return;

    this.applyHero(targetHero);
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  openRandomHero() {
    const allHeroes = heroService.getAllHeroes();
    const randomHero = allHeroes[Math.floor(Math.random() * allHeroes.length)];
    if (!randomHero) return;

    this.applyHero(randomHero);
    wx.pageScrollTo({ scrollTop: 0, duration: 200 });
  },

  goBackToIndex() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  /** 保存当前展示的人物画像（支持接口“图片”远程图与本地回退图）。 */
  saveHeroPortrait() {
    const imageSrc = this.data.displayImage || (this.data.hero && this.data.hero.localAvatar);
    if (!imageSrc) return;

    wx.showLoading({ title: '保存画像中', mask: true });
    wx.getImageInfo({
      src: imageSrc,
      success: (imageInfo) => {
        wx.saveImageToPhotosAlbum({
          filePath: imageInfo.path,
          success: () => {
            wx.hideLoading();
            wx.showToast({ title: '画像已存至相册', icon: 'success' });
          },
          fail: (error) => {
            wx.hideLoading();
            this.handleAlbumSaveError(error);
          }
        });
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '画像读取失败，请确认图片域名已配置', icon: 'none' });
      }
    });
  },

  handleAlbumSaveError(error) {
    const errorMessage = (error && error.errMsg) || '';
    if (errorMessage.indexOf('auth') === -1) {
      wx.showToast({ title: '未能保存到相册', icon: 'none' });
      return;
    }

    wx.showModal({
      title: '需要相册权限',
      content: '请在设置中允许保存图片到相册后重试。',
      confirmText: '去设置',
      cancelText: '取消',
      success: function (result) {
        if (result.confirm) {
          wx.openSetting();
        }
      }
    });
  },

  onShareAppMessage() {
    const hero = this.data.hero;
    if (!hero) {
      return { title: '梁山好汉图鉴', path: '/pages/index/index' };
    }
    return {
      title: '水浒人物小传：' + hero.name + '（' + hero.nickname + '）',
      path: '/pages/detail/detail?id=' + hero.id,
      imageUrl: hero.avatar
    };
  },

  onShareTimeline() {
    const hero = this.data.hero;
    if (!hero) {
      return { title: '梁山好汉图鉴', query: '' };
    }
    return {
      title: hero.name + ' · ' + hero.rank + '｜梁山好汉图鉴',
      query: 'id=' + hero.id,
      imageUrl: hero.avatar
    };
  }
});
