// 头像状态 → 图片/动图路径（渲染进程和 node 测试共用）
// 优先 avatars/<成员>-<状态>.webp（循环动图），缺图/加载失败回退 avatars/<成员>-<状态>.png，
// 再回退到成员形象图 <成员>.png，最后由界面画彩色圆圈占位
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AvatarUtil = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const STATES = ['idle', 'thinking', 'working', 'happy', 'error', 'sleeping'];

  function candidates(member, status) {
    const base = member.avatar || `avatars/${member.id}.png`;
    const list = [];
    if (STATES.includes(status)) {
      list.push(`avatars/${member.id}-${status}.webp`);
      list.push(`avatars/${member.id}-${status}.png`);
    }
    list.push(base);
    return list;
  }

  return { STATES, candidates };
});
