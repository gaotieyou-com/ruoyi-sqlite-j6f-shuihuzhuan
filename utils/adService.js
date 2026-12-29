/**
 * 激励视频封装：统一处理“展示失败自动重载一次”和监听器解绑。
 * 微信的激励视频实例是全局单例，页面卸载时必须解绑，避免重复回调。
 */
function createRewardedAdSession(adUnitId) {
  let rewardedAd = null;
  let activeCallback = null;

  function removeListeners() {
    if (rewardedAd) {
      rewardedAd.offClose(handleAdClose);
      rewardedAd.offError(handleAdError);
    }
    activeCallback = null;
  }

  function handleAdClose(result) {
    const callback = activeCallback;
    removeListeners();
    if (callback) {
      callback(Boolean(result && result.isEnded), null);
    }
  }

  function handleAdError(error) {
    const callback = activeCallback;
    removeListeners();
    if (callback) {
      callback(false, error || new Error('激励视频播放失败'));
    }
  }

  function getInstance() {
    if (!adUnitId || typeof wx.createRewardedVideoAd !== 'function') {
      return null;
    }
    if (!rewardedAd) {
      rewardedAd = wx.createRewardedVideoAd({ adUnitId: adUnitId });
    }
    return rewardedAd;
  }

  /**
   * 展示广告并把结果通过回调返回：isEnded=true 表示用户完整看完。
   * error 非空代表广告本身不可用，调用方可以据此决定是否提供降级方案。
   */
  function show(onComplete) {
    const instance = getInstance();
    if (!instance) {
      onComplete(false, new Error('当前环境不支持激励视频'));
      return;
    }

    removeListeners();
    activeCallback = onComplete;
    instance.onClose(handleAdClose);
    instance.onError(handleAdError);

    wx.showLoading({ title: '载入视频', mask: true });
    instance.show()
      .catch(function () {
        return instance.load().then(function () {
          return instance.show();
        });
      })
      .then(function () {
        wx.hideLoading();
      })
      .catch(function (error) {
        wx.hideLoading();
        handleAdError(error);
      });
  }

  function destroy() {
    removeListeners();
    rewardedAd = null;
  }

  return {
    show: show,
    destroy: destroy
  };
}

module.exports = {
  createRewardedAdSession: createRewardedAdSession
};
