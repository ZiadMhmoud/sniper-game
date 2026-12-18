// الحالة المشتركة للماتش: أي متغير أكتر من ملف بيقراه أو بيغيّره بيبقى هنا
export const MAG = 5, COOLDOWN = 2.5, ZOOM = [20, 9];      // الخزنة، الوقت بين الطلقتين (ثانية)، زاوية السكوب
export const keys = {};                                    // الأزرار المضغوطة (كيبورد ولمس)
export const $ = id => document.getElementById(id);

export const state = {
  // ?online بيلعب ضد شخص (عن طريق server/server.js) بدل البوت؛ ?online=ws://address:2567 لجهاز تاني
  online: new URLSearchParams(location.search).get('online'),
  net: null, peer: null,               // peer = آخر حاجة اللاعب التاني قالها
  // أنا
  ammo: MAG, cooldown: 0, myHp: 100, myDead: -1,           // myDead / dead: ثواني من ساعة الوقوع، -1 = عايش
  scoped: false, zoom: 0, winded: 0, yaw: 0, pitch: 0, firstPerson: false, noLock: false,
  shake: 0,                            // اهتزاز الكاميرا بعد انفجار
  tauntUntil: 0,
  // الخصم
  hp: 100, dead: -1,
  // الماتش
  inSight: false,                      // الخصم شايفني دلوقتي؟
  fighting: false, myScore: 0, foeScore: 0, heads: 0, matchOver: 0, rounds: [],
  paused: false, pausedAt: 0, time: 0,
  message: '',                         // رسالة تظهر في الـHUD أول فريم جاي
};
export const failed = () => state.message = 'مجسم متحمّلش';


