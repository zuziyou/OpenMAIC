import type { IcebreakerHook } from '@/lib/icebreaker/types';

export interface IcebreakerGame extends IcebreakerHook {
  teaser: string;
  context: string;
  hints: string[];
  result: string;
  detail: string;
  reactions: [right: string, wrong: string];
}

export const games: IcebreakerGame[] = [
  {
    id: 'bond-price',
    domain: '商业金融',
    teaser: '利率只涨了 1 个百分点，一张 10 年期国债会跌多少？',
    question: '利率从 3% 涨到 4%，手里这张 10 年期国债会跌多少？',
    context: '你花 100 元买下它，每年收 3 元利息，10 年后拿回本金。现在新债给的利息更高了。',
    options: ['约跌 1%', '约跌 8%', '约跌 30%'],
    hints: ['只差一点', '被放大了', '会大跌'],
    answerIndex: 1,
    result: '−8.1%',
    detail: '100 元 → 91.9 元',
    explanation: '旧债每年仍只付 3 元。想让它和新债一样有吸引力，今天的卖价就要降到约 91.9 元。',
    reactions: [
      '猜中了！为什么一年只差 1 元，今天的价格却差了 8 元？',
      '想想接下来的十年。新债每年都多付一点，这些差额会累起来。',
    ],
  },
  {
    id: 'duplicate-refund',
    domain: 'AI 科技',
    teaser: '让 AI 客服自动退款，它为什么可能一口气退 12 次？',
    question: '你只申请退一笔钱，AI 客服却发出了 12 个退款请求。为什么？',
    context: '第一笔钱已经退了，但确认消息慢了一拍。AI 一直没等到回音，就又试了 11 次。',
    options: ['订单被买了 12 次', '重试被当成新退款', '系统把金额乘了 12'],
    hints: [],
    answerIndex: 1,
    result: '12 次',
    detail: '1 笔订单 · 12 个请求',
    explanation: '没收到回音也可能已经成功。如果每次重试都当作新退款，同一笔钱就可能被退 12 次。',
    reactions: [
      '猜中了！给同一笔退款一个固定编号，就能认出哪些请求是重复的。',
      '你只买了一次。问题出在每次重新发送时，系统又打了一次款。',
    ],
  },
  {
    id: 'shorter-queue',
    domain: '日常逻辑',
    teaser: '排队时换到看起来更短的那一队，真的更快吗？',
    question: '左边排了 2 个人，右边排了 4 个人。排哪边更早轮到你？',
    context: '左边每个人都要办 3 分钟，右边每个人只需 1 分钟。两边现在同时开始办理。',
    options: ['排 2 人的左边', '排 4 人的右边', '两边一样快'],
    hints: [],
    answerIndex: 1,
    result: '4 分钟',
    detail: '左边 6 分钟 · 右边 4 分钟',
    explanation: '2 个人各办 3 分钟，一共是 6 分钟。4 个人各办 1 分钟，长队反而让你少等 2 分钟。',
    reactions: [
      '猜中了！你看到了每个人要办多久，人数只是线索之一。',
      '短队看起来很诱人。把每个人要用的时间加起来，答案就翻过来了。',
    ],
  },
  {
    id: 'game-frames',
    domain: '游戏影视',
    teaser: '电影一秒 24 帧不觉得卡，游戏 30 帧为什么还会觉得慢？',
    question: '电影可以流畅地播，游戏画面也很连贯。为什么按下跳跃时，你还会觉得慢半拍？',
    context: '电影已经拍好了。游戏却要等你按键，算出角色的位置，再把新画面送到屏幕上。',
    options: ['电影的帧数更高', '游戏角色比较重', '按键还要等画面回应'],
    hints: [],
    answerIndex: 2,
    result: '33 毫秒',
    detail: '30 帧/秒下，两帧的时间间隔',
    explanation:
      '每秒 30 帧时，每两帧约隔 33 毫秒。看电影不用等按键反馈，玩游戏却能感觉到按键和动作之间的延迟。',
    reactions: [
      '猜中了！一旦要亲手控制，你就会对等待格外敏感。',
      '把手放到按钮上再想想。影响手感的，还有按下去和看到动作之间的时间。',
    ],
  },
];
