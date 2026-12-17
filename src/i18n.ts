import { airingStatus } from './schedule.ts'
import { createContext, useContext } from 'react'
import type { Language, Item } from './contracts'

const english: Record<string, string> = {
  新番表: 'Seasons',
  连载中: 'Airing',
  不定期更新: 'Irregular schedule',
  我的追番: 'Watchlist',
  观看历史: 'History',
  人气: 'Popularity',
  评分: 'Rating',
  首播时间: 'Premiere date',
  最新: 'Newest',
  名称: 'Title',
  全部: 'All',
  选择季度: 'Choose a season',
  上一年: 'Previous year',
  年份: 'Year',
  下一年: 'Next year',
  回到本季: 'Current season',
  筛选与排序: 'Filter & sort',
  排序: 'Sort by',
  最近追番: 'Recently added',
  类型: 'Format',
  全部类型: 'All formats',
  播放线路: 'Source',
  全部线路: 'All sources',
  重置: 'Reset',
  应用: 'Apply',
  搜索结果: 'Search results',
  下一季: 'Next season',
  上一季: 'Previous season',
  星期: 'Weekday',
  网格: 'Grid',
  时间线: 'Timeline',
  清空历史: 'Clear history',
  没有符合条件的番剧: 'No matches for these filters',
  还没有追番: 'Your watchlist is empty',
  暂无观看历史: 'No watch history yet',
  未找到番剧: 'No shows found',
  移除记录: 'Remove from history',
  返回: 'Back',
  上一周: 'Previous week',
  下一周: 'Next week',
  选择日期: 'Choose date',
  今天: 'Today',
  切换星期: 'Change weekday',
  哔哩哔哩: 'Bilibili',
  '哔哩哔哩 · 港澳台': 'Bilibili · HK/MO/TW',
  '哔哩哔哩 · 港澳': 'Bilibili · HK/MO',
  '哔哩哔哩 · 台湾': 'Bilibili · TW',
  巴哈姆特动画疯: 'Bahamut Anime',
  动画疯: 'Bahamut Anime',
  '动画疯 · 香港': 'Bahamut · HK',
  爱壹帆: 'iYF',
  '木棉花 TW': 'Muse TW',
  '木棉花 HK': 'Muse HK',
  'Ani-One 中文': 'Ani-One Chinese',
  曼迪: 'Mighty Media',
  回归线娱乐: 'Tropics Entertainment',
  浅色: 'Light',
  深色: 'Dark',
  跟随系统: 'System',
  已清除登录信息: 'Session cleared',
  清除失败: 'Could not clear the session',
  取消: 'Cancel',
  清除: 'Clear',
  平台账号: 'Accounts',
  在默认浏览器登录巴哈姆特并使用浏览器播放: 'Sign in and watch Bahamut in your default browser',
  无法打开系统浏览器: 'Could not open the browser',
  登录窗口不可用: 'Could not open sign-in window',
  登录: 'Sign in',
  动画疯播放: 'Bahamut player',
  动画疯播放位置: 'Where to play Bahamut',
  客户端: 'In app',
  浏览器: 'Browser',
  语言: 'Language',
  设置: 'Settings',
  外观: 'Appearance',
  播出时间: 'Time zone',
  北京时间: 'Beijing (UTC+8)',
  日本时间: 'Tokyo (UTC+9)',
  番剧目录: 'Catalog',
  同步中: 'Syncing',
  同步: 'Sync',
  无法打开番剧目录: 'Could not load the catalog',
  暂时无法打开登录页: 'Could not open sign-in page',
  '请在浏览器选择 Google 登录，动画疯将使用同一浏览器播放':
    'Choose Google in your browser. Bahamut will play there.',
  目录已更新: 'Catalog updated',
  '同步失败，已保留本地目录': 'Sync failed. Your local catalog is unchanged.',
  主导航: 'Main navigation',
  搜索全部季度: 'Search all seasons',
  搜索番剧: 'Search anime',
  清空搜索: 'Clear search',
  '清空观看历史？': 'Clear watch history?',
  清空: 'Clear',
  关闭: 'Close',
  取消追番: 'Remove from watchlist',
  追番: 'Watchlist',
  已追番: 'In watchlist',
  加载中: 'Loading',
  不支持这个链接: 'Unsupported link',
  这条线路已在列表中: 'This source is already listed',
  '每部番最多添加 12 条线路': 'Up to 12 custom sources per show',
  线路保存失败: 'Could not save the source',
  移除: 'Remove',
  添加线路: 'Add source',
  播放链接: 'Watch link',
  粘贴播放页链接: 'Paste a watch page URL',
  添加: 'Add',
  查看简介: 'Read synopsis',
  浏览器播放: 'Open in browser',
  继续播放: 'Resume',
  播放: 'Play',
  打开浏览器失败: 'Could not open your browser',
  '更新失败，已保留原选集': 'Refresh failed. Previous episodes are still available.',
  暂时无法读取选集: 'Could not load episodes',
  加载失败: 'Could not load',
  '播放失败，请重试或切换线路': 'Playback failed. Retry or choose another source.',
  线路: 'Sources',
  暂无线路: 'No sources yet',
  移除线路: 'Remove source',
  选集: 'Episodes',
  刷新选集: 'Refresh episodes',
  播放本集: 'Play episode',
  站内播放: 'Open player',
  等待正片: 'Waiting for content',
  等待画面: 'Waiting for video',
  模型加载中: 'Loading model',
  '受保护 · 原画': 'Protected · Original',
  '高分辨率 · 原画': 'High resolution · Original',
  '设备不支持 · 原画': 'Unsupported · Original',
  '超分失败 · 原画': 'Upscaling failed · Original',
  切换中: 'Switching',
  弹幕: 'Danmaku',
  弹幕设置: 'Danmaku settings',
  'AI 超分': 'AI upscale',
  倍速: 'Speed',
  在浏览器中打开: 'Open in browser',
  刷新网页: 'Reload page',
  '全屏播放 (F11)，按 Esc 退出': 'Fullscreen (F11). Esc to exit',
  关闭播放器: 'Close player',
  不透明度: 'Opacity',
}
export const LanguageContext = createContext<Language>('zh')
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function strings(language: Language) {
  const en = language === 'en'
  const t = (key: string) => (en ? (english[key] ?? key) : key)
  const weekdays = en
    ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    : ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
  const seasons = en ? ['Winter', 'Spring', 'Summer', 'Fall'] : ['冬季', '春季', '夏季', '秋季']
  const types: Record<string, string> = {
    tv: 'TV',
    web: en ? 'Web' : '网络动画',
    movie: en ? 'Movie' : '剧场版',
    ova: 'OVA',
  }
  const seasonName = (q: number) =>
    en ? seasons[q % 4] + ' ' + Math.floor(q / 4) : Math.floor(q / 4) + ' ' + seasons[q % 4]
  const date = (m: number, d: number) => (en ? months[m - 1] + ' ' + d : m + ' 月 ' + d + ' 日')
  const year = (n: number) => String(n) + (en ? '' : '年')
  const schedule = (i: Item, status = airingStatus(i)) => {
    if (status === 'finished') return year(i.date.year)
    if (status === 'upcoming') return date(i.date.month, i.date.date) + (en ? ' premiere' : '首播')
    if (i.weeklyAt == null) return t('不定期更新')
    return weekdays[i.slot.day] + ' ' + i.slot.time
  }
  const progress = (row?: { label: string } | null) =>
    row?.label ? (en ? 'Ep. ' + row.label : '第 ' + row.label + ' 集') : ''
  const count = (n: number) => n + (en ? (n === 1 ? ' episode' : ' episodes') : ' 集')
  const source = (name: string) =>
    en
      ? t(name)
          .replace(/ · 自添 (\d+)$/, ' · Custom $1')
          .replace(/^[^·]+?(?= · Custom | P\d+|$)/, t)
          .replace(/^爱壹帆/, 'iYF')
          .replace(/^哔哩哔哩/, 'Bilibili')
          .replace(/^动画疯/, 'Bahamut')
      : name
  return {
    t,
    en,
    language,
    weekdays,
    seasons,
    types,
    seasonName,
    date,
    year,
    schedule,
    progress,
    count,
    source,
    monthRange: (i: number) =>
      en ? months[i * 3] + ' – ' + months[i * 3 + 2] : i * 3 + 1 + ' – ' + (i * 3 + 3) + ' 月',
  }
}
const locales = { zh: strings('zh'), en: strings('en') }
export function useStrings() {
  return locales[useContext(LanguageContext)]
}
