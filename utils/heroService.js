/**
 * 人物数据服务：统一从接口 https://api.j6f.cn/api/heroes 拉取，不再依赖本地静态 data/heroes.js。
 * 支持 page/limit 分页请求、keyword 服务端检索，以及全量分页拉取缓存供榜单筛选与详情关联使用。
 */
const HEROES_API_URL = 'https://api.j6f.cn/api/heroes';
const API_ORIGIN = 'https://api.j6f.cn';
const DEFAULT_PAGE_LIMIT = 123;
const REQUEST_TIMEOUT = 15000;

const FEMALE_HERO_NAMES = ['扈三娘', '顾大嫂', '孙二娘'];
const CIVIL_ROLE_NAMES = ['军师', '文职', '法师', '后勤', '行刑', '炮兵'];

const CHINESE_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

let allHeroesCache = [];
let allHeroesLoaded = false;
let loadingAllPromise = null;

/**
 * 将 1-108 的座次转换为中文数字，用于榜册标题，如“第十四席”。
 */
function toChineseNumber(value) {
  const number = Number(value);
  if (!number || number < 1) {
    return '';
  }
  if (number < 10) {
    return CHINESE_DIGITS[number];
  }
  if (number < 20) {
    return '十' + (number % 10 ? CHINESE_DIGITS[number % 10] : '');
  }
  if (number < 100) {
    const tens = Math.floor(number / 10);
    const ones = number % 10;
    return CHINESE_DIGITS[tens] + '十' + (ones ? CHINESE_DIGITS[ones] : '');
  }
  const remainder = number - 100;
  if (!remainder) {
    return '一百';
  }
  return '一百' + (remainder < 10 ? '零' : '') + toChineseNumber(remainder);
}

function isPeacefulEnding(hero) {
  const fate = hero.fate || '';
  const ending = hero.ending || '';
  return fate === '善终'
    || fate === '功成身退'
    || /辞官|隐居|返乡|回乡|出家|打鱼为生|返乡为民/.test(ending);
}

function isBattleEnding(hero) {
  return (hero.ending || '').indexOf('战死') !== -1
    || hero.fate === '战死沙场'
    || hero.fate === '为国捐躯';
}

function buildPresetDefinitions() {
  return {
    all: { title: '全部一百单八将', match: function () { return true; } },
    tian: {
      title: '三十六天罡',
      match: function (hero) { return hero.category === 'tian'; }
    },
    di: {
      title: '七十二地煞',
      match: function (hero) { return hero.category === 'di'; }
    },
    rank: {
      title: '武力参考榜',
      match: function () { return true; },
      sortByPower: true
    },
    cavalry: { title: '马军头领', match: function (hero) { return hero.role === '马军'; } },
    infantry: { title: '步军头领', match: function (hero) { return hero.role === '步军'; } },
    navy: { title: '水军头领', match: function (hero) { return hero.role === '水军'; } },
    strategist: {
      title: '文臣谋士',
      match: function (hero) { return hero.role === '军师' || hero.role === '文职'; }
    },
    female: {
      title: '巾帼女将',
      match: function (hero) { return FEMALE_HERO_NAMES.indexOf(hero.name) !== -1; }
    },
    peaceful: { title: '归隐善终', match: isPeacefulEnding },
    battle: { title: '战死沙场', match: isBattleEnding },
    intel: { title: '江湖耳目', match: function (hero) { return hero.role === '情报'; } },
    power_95: { title: '武力 95 以上', match: function (hero) { return hero.power >= 95; }, sortByPower: true },
    power_90: { title: '武力 90–94', match: function (hero) { return hero.power >= 90 && hero.power < 95; }, sortByPower: true },
    power_85: { title: '武力 85–89', match: function (hero) { return hero.power >= 85 && hero.power < 90; }, sortByPower: true },
    power_80: { title: '武力 80 至 84', match: function (hero) { return hero.power < 85; }, sortByPower: true },
    fate_peaceful: { title: '归隐善终', match: isPeacefulEnding },
    fate_battle: { title: '战死沙场', match: isBattleEnding },
    fate_poison: {
      title: '遭毒酒所害',
      match: function (hero) { return (hero.ending || '').indexOf('毒') !== -1; }
    },
    fate_self: {
      title: '自尽殉义',
      match: function (hero) {
        const ending = hero.ending || '';
        return ending.indexOf('自缢') !== -1 || ending.indexOf('自刎') !== -1;
      }
    },
    role_horse: { title: '马军头领', match: function (hero) { return hero.role === '马军'; } },
    role_foot: { title: '步军头领', match: function (hero) { return hero.role === '步军'; } },
    role_water: { title: '水军头领', match: function (hero) { return hero.role === '水军'; } },
    role_civil: {
      title: '文职与杂艺头领',
      match: function (hero) { return CIVIL_ROLE_NAMES.indexOf(hero.role) !== -1; }
    }
  };
}

const PRESET_DEFINITIONS = buildPresetDefinitions();

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || '').trim());
}

/**
 * 解析接口“图片”字段：完整 http(s) 地址直接使用；/uploads 开头的相对地址补接口域名；
 * 未上传完整地址的数据（如仅存的文件名 017.jpg）回退到本地对应座次画像，保证详情图可正常显示。
 */
function resolveDetailImage(rawImage, localAvatar) {
  const value = String(rawImage || '').trim();
  if (isHttpUrl(value)) {
    return value;
  }
  if (value.indexOf('/uploads/') === 0) {
    return API_ORIGIN + value;
  }
  return localAvatar;
}

/**
 * 接口字段与小程序视图字段一一对应，并补齐页面展示所需的派生字段。
 */
function normalizeHeroForView(rawHero) {
  const hero = rawHero || {};
  const seat = Number(hero.seat || hero.id) || 0;
  const id = Number(hero.id || hero.seat) || 0;
  const category = hero.category || (seat > 36 ? 'di' : 'tian');
  const localAvatar = '/images/heroes/hero_' + (seat || id) + '.jpg';
  const apiAvatar = typeof hero.avatar === 'string' ? hero.avatar.trim() : '';
  const avatar = (apiAvatar.indexOf('/images/') === 0 || isHttpUrl(apiAvatar)) ? apiAvatar : localAvatar;
  const rawDetailImage = hero['图片'] == null ? '' : String(hero['图片']);
  const detailImage = isHttpUrl(rawDetailImage)
    ? rawDetailImage.trim()
    : (rawDetailImage.trim().indexOf('/uploads/') === 0 ? API_ORIGIN + rawDetailImage.trim() : '');

  return Object.assign({}, hero, {
    id: id,
    seat: seat,
    power: Number(hero.power || 0),
    category: category,
    avatar: avatar,
    localAvatar: localAvatar,
    detailImage: detailImage || localAvatar,
    displayImage: resolveDetailImage(rawDetailImage, localAvatar),
    hasRemoteDetailImage: Boolean(detailImage),
    groupShortLabel: category === 'tian' ? '天罡' : '地煞',
    groupFullLabel: category === 'tian' ? '三十六天罡' : '七十二地煞',
    seatText: toChineseNumber(seat),
    seatLabel: '第' + toChineseNumber(seat) + '席',
    nicknameLabel: hero.nickname ? '「' + hero.nickname + '」' : ''
  });
}

function requestHeroesPage(options) {
  const opts = options || {};
  const page = Math.max(1, Number(opts.page) || 1);
  const limit = Math.max(1, Number(opts.limit) || DEFAULT_PAGE_LIMIT);
  const data = { page: page, limit: limit };
  if (opts.keyword && String(opts.keyword).trim()) {
    data.keyword = String(opts.keyword).trim();
  }

  return new Promise(function (resolve, reject) {
    wx.request({
      url: HEROES_API_URL,
      method: 'GET',
      data: data,
      timeout: REQUEST_TIMEOUT,
      success: function (res) {
        const body = res && res.data;
        const statusOk = res && res.statusCode >= 200 && res.statusCode < 300;
        if (!statusOk || !body || (body.code !== 0 && body.code !== 200 && body.code !== undefined)) {
          const message = (body && body.msg) || '人物接口请求失败（状态码 ' + (res && res.statusCode) + '）';
          reject(new Error(message));
          return;
        }

        const payload = body.data || body;
        const rawRows = Array.isArray(payload)
          ? payload
          : (payload.rows || payload.list || payload.items || []);
        if (!Array.isArray(rawRows)) {
          reject(new Error('人物接口返回格式不正确'));
          return;
        }

        const rows = rawRows.map(normalizeHeroForView);
        const total = payload && payload.total != null ? Number(payload.total) : rows.length;
        const responsePage = Number(payload && payload.page) || page;
        const responseLimit = Number(payload && payload.limit) || limit;
        const totalPages = total > 0 ? Math.ceil(total / responseLimit) : 0;

        resolve({
          rows: rows,
          total: total,
          page: responsePage,
          limit: responseLimit,
          totalPages: totalPages,
          hasMore: responsePage < totalPages
        });
      },
      fail: function (error) {
        const errMsg = (error && error.errMsg) || '网络请求失败';
        reject(new Error('无法连接人物数据接口：' + errMsg));
      }
    });
  });
}

/**
 * 分页请求入口：支持 requestHeroesPage({ page, limit, keyword }) 或 (page, limit)。
 */
function fetchHeroesPage(pageOrOptions, maybeLimit) {
  const options = typeof pageOrOptions === 'object'
    ? pageOrOptions
    : { page: pageOrOptions, limit: maybeLimit };
  return requestHeroesPage(options);
}

function collectAllPages(page, limit, collected) {
  return fetchHeroesPage({ page: page, limit: limit }).then(function (result) {
    const merged = collected.concat(result.rows);
    if (result.rows.length === 0 || merged.length >= result.total || !result.hasMore) {
      const uniqueMap = Object.create(null);
      merged.forEach(function (hero) {
        uniqueMap[hero.id] = hero;
      });
      return Object.keys(uniqueMap)
        .map(function (key) { return uniqueMap[key]; })
        .sort(function (first, second) { return first.seat - second.seat; });
    }
    return collectAllPages(page + 1, limit, merged);
  });
}

/**
 * 分页拉取全量接口数据并做内存缓存（首页/分类/关联推荐等需要跨页筛选的场景使用）。
 */
function ensureHeroesLoaded(forceRefresh) {
  if (allHeroesLoaded && !forceRefresh) {
    return Promise.resolve(allHeroesCache.slice());
  }
  if (loadingAllPromise && !forceRefresh) {
    return loadingAllPromise;
  }

  loadingAllPromise = collectAllPages(1, DEFAULT_PAGE_LIMIT, [])
    .then(function (heroes) {
      allHeroesCache = heroes;
      allHeroesLoaded = true;
      loadingAllPromise = null;
      return allHeroesCache.slice();
    })
    .catch(function (error) {
      loadingAllPromise = null;
      throw error;
    });

  return loadingAllPromise;
}

function getAllHeroes() {
  return allHeroesCache.slice();
}

function getHeroById(id) {
  const targetId = Number(id);
  return allHeroesCache.find(function (hero) { return hero.id === targetId; }) || null;
}

function getHeroesByGroup(category) {
  return allHeroesCache.filter(function (hero) { return hero.category === category; });
}

function getFeaturedHeroes(offset, count) {
  if (!allHeroesCache.length || !count) {
    return [];
  }
  const start = Math.max(0, Number(offset) || 0) % allHeroesCache.length;
  const result = [];
  for (let index = 0; index < count; index += 1) {
    result.push(allHeroesCache[(start + index) % allHeroesCache.length]);
  }
  return result;
}

function getHeroesByPreset(presetKey) {
  const definition = PRESET_DEFINITIONS[presetKey] || PRESET_DEFINITIONS.all;
  const matchedHeroes = allHeroesCache.filter(definition.match);

  if (definition.sortByPower) {
    return matchedHeroes.sort(function (first, second) {
      return second.power - first.power || first.seat - second.seat;
    });
  }
  return matchedHeroes.sort(function (first, second) { return first.seat - second.seat; });
}

function getPresetTitle(presetKey) {
  return (PRESET_DEFINITIONS[presetKey] || PRESET_DEFINITIONS.all).title;
}

function countHeroesByPreset(presetKey) {
  if (!allHeroesLoaded) {
    return 0;
  }
  return allHeroesCache.filter((PRESET_DEFINITIONS[presetKey] || PRESET_DEFINITIONS.all).match).length;
}

function searchHeroes(keyword) {
  const query = String(keyword || '').trim();
  if (!query) {
    return [];
  }

  return allHeroesCache
    .filter(function (hero) {
      const searchableFields = [
        hero.name,
        hero.nickname,
        hero.rank,
        hero.weapon,
        hero.origin,
        hero.title,
        hero.role,
        hero.specialty,
        hero.story
      ];
      return searchableFields.some(function (field) {
        return Boolean(field && String(field).indexOf(query) !== -1);
      });
    })
    .sort(function (first, second) {
      function score(hero) {
        if (hero.name === query || hero.nickname === query) return 0;
        if (hero.name.indexOf(query) === 0 || hero.nickname.indexOf(query) === 0) return 1;
        return 2;
      }
      return score(first) - score(second) || first.seat - second.seat;
    });
}

function isVipUser() {
  try {
    return Boolean(wx.getStorageSync('isVip'));
  } catch (error) {
    return false;
  }
}

/**
 * 生成分页页码按钮序列（最多显示 maxButtons 个连续页码）。
 */
function buildPageNumbers(currentPage, totalPages, maxButtons) {
  const total = Number(totalPages) || 0;
  const maxCount = Number(maxButtons) || 5;
  if (total <= 0) return [];
  const count = Math.min(total, maxCount);
  let start = Math.max(1, currentPage - Math.floor(count / 2));
  if (start + count - 1 > total) {
    start = total - count + 1;
  }
  const pages = [];
  for (let page = start; page < start + count; page += 1) {
    pages.push(page);
  }
  return pages;
}

function paginateList(list, page, pageSize) {
  const source = Array.isArray(list) ? list : [];
  const size = Math.max(1, Number(pageSize) || 20);
  const total = source.length;
  const totalPages = total > 0 ? Math.ceil(total / size) : 0;
  const currentPage = Math.min(Math.max(1, Number(page) || 1), Math.max(1, totalPages));
  const start = (currentPage - 1) * size;

  return {
    rows: source.slice(start, start + size),
    currentPage: currentPage,
    totalCount: total,
    totalPages: totalPages,
    pageNumbers: buildPageNumbers(currentPage, totalPages)
  };
}

module.exports = {
  HEROES_API_URL: HEROES_API_URL,
  DEFAULT_PAGE_LIMIT: DEFAULT_PAGE_LIMIT,
  fetchHeroesPage: fetchHeroesPage,
  ensureHeroesLoaded: ensureHeroesLoaded,
  normalizeHeroForView: normalizeHeroForView,
  buildPageNumbers: buildPageNumbers,
  paginateList: paginateList,
  getAllHeroes: getAllHeroes,
  getHeroById: getHeroById,
  getHeroesByGroup: getHeroesByGroup,
  getFeaturedHeroes: getFeaturedHeroes,
  getHeroesByPreset: getHeroesByPreset,
  getPresetTitle: getPresetTitle,
  countHeroesByPreset: countHeroesByPreset,
  searchHeroes: searchHeroes,
  isVipUser: isVipUser
};
