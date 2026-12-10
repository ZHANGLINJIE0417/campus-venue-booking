/**
 * 【模块职责】场地校园门户展示元数据映射（实景封面图、楼栋归属、服务对象、借用须知）
 * 【对应需求编号】FR02, 第8.1节
 * 【负责成员】赖志鹏
 */
export function getVenueCover(venue) {
  const code = String(venue?.code || '').toUpperCase();
  const name = String(venue?.name || '');
  if (code.includes('401') || name.includes('舞') || name.includes('排练')) {
    return '/venues/dance-studio.jpg';
  }
  if (code.includes('201') || code.includes('302') || name.includes('报告厅') || name.includes('多功能厅')) {
    return '/venues/lecture-hall.jpg';
  }
  if (code.includes('301') || code.includes('402') || name.includes('会议') || name.includes('辩论')) {
    return '/venues/meeting-hall.jpg';
  }
  return '/venues/activity-room.jpg';
}

export function getVenueBuilding(location) {
  const loc = String(location || '');
  const parts = loc.split(/\s+/);
  return parts[0] || loc || '大学城校园';
}

export function getVenueServiceAudience(venue) {
  if (venue?.capacity >= 100) {
    return '校级学生组织、各学院学生社团、团委指导教师';
  }
  return '校内注册学生社团、学生骨干、指导教师';
}

export function getVenueCategoryTag(venue) {
  const name = String(venue?.name || '');
  if (name.includes('报告厅') || name.includes('多功能厅')) return '讲座路演';
  if (name.includes('舞') || name.includes('排练')) return '文体排练';
  if (name.includes('会议') || name.includes('辩论')) return '研讨辩论';
  return '社团活动';
}
