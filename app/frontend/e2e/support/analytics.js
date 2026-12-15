import { createTraining, completeRound } from './app';
export async function analyticsTraining(page, complete = true) {
  const csv = Buffer.from('\ufeff组织,用户ID,姓名,性别,年龄,班级,年级\n' + Array.from({
    length: 28
  }, (_, i) => `${i < 14 ? '学校甲' : '学校乙'},A${String(i + 1).padStart(4, '0')},分析学生${i + 1},男,14,${i % 7 + 1}班,八年级`).join('\n'));
  const training = await createTraining(page, 28, 'mixed', csv);
  if (complete) await completeRound(page, training.trainingId, training.roundId, p => p.student.externalId === 'A0001' ? 0 : 8);
  return training;
}
