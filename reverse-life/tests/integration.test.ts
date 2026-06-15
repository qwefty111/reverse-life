import { describe, it, expect } from 'vitest';
import {
  createSession, addEvidence, addLifeEvent, upsertPerson,
  upsertLifeStage, upsertDecisionNode, createRoute, addScene, listLifeStages,
  listTransferCandidates, listScenes, getSession, deleteSession, getRoute,
} from '../lib/game/db';
import { auditNarrative } from '../lib/game/auditor';
import { decidePace, scoreTransferNode } from '../lib/game/engine';

/**
 * 集成测试：完整首局闭环的数据流逻辑（对应 spec 第十九章 10 项）。
 * 这些测试验证数据在各表之间正确流转，不调真实 LLM。
 * getDb 单例会在测试时创建临时文件 db，每个测试用独立 sessionId 隔离。
 */
describe('集成测试：完整首局闭环', () => {
  it('1. 创建匿名存档', async () => {
    const s = await createSession('测试乘客');
    expect(s.id).toMatch(/^sess_/);
    expect(s.game_state).toBe('awakening');
    expect(s.nickname).toBe('测试乘客');
    // 验证存档可查回
    const got = await getSession(s.id);
    expect(got?.id).toBe(s.id);
  });

  it('2-3. 完成基础身份（采集证据）', async () => {
    const s = await createSession('林晚');
    await addEvidence(s.id, '我今年32岁', 'confirmed_fact', 'identity', null, 0.9);
    await addEvidence(s.id, '住在宁波', 'confirmed_fact', 'location', null, 0.9);
    await addEvidence(s.id, '做AI软件开发', 'confirmed_fact', 'career', null, 0.9);
    await addLifeEvent(s.id, { title: '现在的生活', event_year: 2026, info_type: 'confirmed_fact', confidence: 0.9 });
    // 验证互动计数推进后节奏引擎响应
    const updated = await getSession(s.id);
    const pace = decidePace(updated!, '我在宁波做程序员');
    expect(pace).toBeDefined();
  });

  it('4. 添加教育和职业节点', async () => {
    const s = await createSession('测试教育');
    await addLifeEvent(s.id, { title: '高考考上大学', event_year: 2012, info_type: 'confirmed_fact', confidence: 0.9 });
    await addLifeEvent(s.id, { title: '毕业进入互联网公司', event_year: 2016, info_type: 'confirmed_fact', confidence: 0.9 });
    await addLifeEvent(s.id, { title: '转向AI方向', event_year: 2023, info_type: 'confirmed_fact', confidence: 0.9, is_transfer_candidate: 1 });
    // 添加重要人物
    await upsertPerson(s.id, '妈妈', { relation_type: '家人', support_type: '支持' });
    await upsertPerson(s.id, '前同事老王', { relation_type: '同事', support_type: '意见' });
  });

  it('5. 生成人生章节（持久化 life_stages）', async () => {
    const s = await createSession('测试章节');
    for (let i = 0; i < 6; i++) {
      await addEvidence(s.id, `证据片段${i}`, 'confirmed_fact', 'career', null, 0.8);
    }
    await upsertLifeStage(s.id, { title: '在小镇长大', start_age: 0, end_age: 12, ord: 0 });
    await upsertLifeStage(s.id, { title: '求学岁月', start_age: 13, end_age: 22, ord: 1 });
    await upsertLifeStage(s.id, { title: '初入职场', start_age: 23, end_age: 28, ord: 2 });
    await upsertLifeStage(s.id, { title: '转向AI', start_age: 29, end_age: 31, ord: 3 });
    await upsertLifeStage(s.id, { title: '现在', start_age: 32, end_age: 32, ord: 4 });
    const stages = await listLifeStages(s.id);
    expect(stages.length).toBe(5);
    expect(stages[stages.length - 1].title).toBe('现在');
    // 验证顺序
    expect(stages[0].ord).toBe(0);
    expect(stages[4].ord).toBe(4);
  });

  it('6. 生成三个换乘站（评分排序）', async () => {
    const s = await createSession('测试换乘');
    await upsertDecisionNode(s.id, {
      original_choice: '选择了计算机专业', event_year: 2012,
      real_options: '["计算机","金融","医学"]', node_score: 0.85, is_transfer_station: 1,
    });
    await upsertDecisionNode(s.id, {
      original_choice: '毕业去了北京', event_year: 2016,
      real_options: '["北京","上海","老家"]', node_score: 0.72, is_transfer_station: 1,
    });
    await upsertDecisionNode(s.id, {
      original_choice: '转向AI方向', event_year: 2023,
      real_options: '["AI","继续后端","转管理"]', node_score: 0.68, is_transfer_station: 1,
    });
    const candidates = await listTransferCandidates(s.id, 3);
    expect(candidates.length).toBe(3);
    // 验证按分数降序
    expect(candidates[0].node_score).toBeGreaterThanOrEqual(candidates[1].node_score);
    expect(candidates[1].node_score).toBeGreaterThanOrEqual(candidates[2].node_score);
  });

  it('7. 完成第一次换乘（创建路线）', async () => {
    const s = await createSession('测试换乘执行');
    const nodeId = await upsertDecisionNode(s.id, {
      original_choice: '选择了计算机', event_year: 2012, is_transfer_station: 1, node_score: 0.85,
    });
    const route = await createRoute(s.id, null, nodeId, { change: '选择金融专业' });
    expect(route.id).toMatch(/^route_/);
    expect(route.parent_route_id).toBeNull();
    expect(route.branch_node_id).toBe(nodeId);
    // 验证可查回
    const got = await getRoute(route.id);
    expect(got?.id).toBe(route.id);
  });

  it('8. 生成五个平行场景', async () => {
    const s = await createSession('测试平行');
    const route = await createRoute(s.id, null, null, { change: '测试' });
    for (let i = 1; i <= 5; i++) {
      await addScene(route.id, i, `parallel_station_${i}`,
        `第${i}站：场景文本内容`, [{ id: 'a', label: '选项A' }, { id: 'b', label: '选项B' }]);
    }
    const scenes = await listScenes(route.id);
    expect(scenes.length).toBe(5);
    expect(scenes[0].scene_order).toBe(1);
    expect(scenes[4].scene_order).toBe(5);
  });

  it('9. Consistency Auditor 拦截违规（贯穿管线）', async () => {
    // 模拟平行人生第 4 站：只有收益没有代价 → 应被审计拦截
    const audit = auditNarrative({
      narrativeText: '你的事业蒸蒸日上，一切都很好',
      persons: [], currentRouteId: 'route_parallel', originalRouteId: 'route_main',
      baseAge: 32, sceneNumber: 4,
      stateChanges: { career: 'up', economy: 'up' },  // 全 up，无 down
    });
    expect(audit.passed).toBe(false);
    expect(audit.issues.some(i => i.type === 'all_gain_no_cost')).toBe(true);

    // 绝对化诊断也应被拦截
    const diagAudit = auditNarrative({
      narrativeText: '你天生就是一个内向的人',
      persons: [], currentRouteId: 'r', originalRouteId: null,
      baseAge: 30, sceneNumber: 1,
    });
    expect(diagAudit.passed).toBe(false);
  });

  it('10. 删除全部数据（含关联表）', async () => {
    const s = await createSession('待删除');
    await addEvidence(s.id, '信息', 'confirmed_fact', 'identity');
    await addLifeEvent(s.id, { title: '事件' });
    await upsertPerson(s.id, '某人');
    const route = await createRoute(s.id, null, null, { change: 'x' });
    await addScene(route.id, 1, 'test', '文本', []);
    // 删除
    await deleteSession(s.id);
    // 验证主表和关联表都清了
    const gone = await getSession(s.id);
    expect(gone).toBeNull();
    const routes = await listScenes(route.id);
    expect(routes.length).toBe(0); // 路线被删，场景级联清空
  });
});

describe('换乘节点评分算法', () => {
  it('早年决策反事实空间更大', () => {
    const early = scoreTransferNode({ original_choice: '选了文科', event_year: 2008 });
    const late = scoreTransferNode({ original_choice: '换了工作', event_year: 2024 });
    expect(early).toBeGreaterThan(late);
  });

  it('有真实选项记录得分更高', () => {
    const withOpts = scoreTransferNode({
      original_choice: '专业选择', event_year: 2012,
      real_options: '["计算机","金融"]', affected_persons: '["妈妈"]',
    });
    const bare = scoreTransferNode({ original_choice: '专业选择', event_year: 2012 });
    expect(withOpts).toBeGreaterThan(bare);
  });
});
