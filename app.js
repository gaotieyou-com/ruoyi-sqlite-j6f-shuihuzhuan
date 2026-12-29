App({
  globalData: {
    appName: '梁山好汉图108将'
  },

  onLaunch() {
    // 预读本地缓存中的会员标记，避免详情页重复触发解锁弹窗。
    this.globalData.isVip = Boolean(wx.getStorageSync('isVip'));
  }
});
