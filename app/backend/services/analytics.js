const {
  loadRoundResults
} = require('../domain/round-results');
const {
  buildAnalytics,
  validateAnalyticsFilters
} = require('../domain/analytics');
const {
  AppError
} = require('../middleware/errorHandler');
function createAnalyticsService({
  db
}) {
  return {
    async get({
      roundId,
      filters = {}
    }) {
      if (typeof roundId !== 'string' || !/^[1-9]\d{0,19}$/.test(roundId) || BigInt(roundId) > 18446744073709551615n) throw new AppError('INVALID_ROUND', '轮次ID不正确');
      const valid = validateAnalyticsFilters(filters);
      return db.readSnapshot(async tx => {
        const results = await loadRoundResults(tx, roundId);
        const roster = results.round.round_no === 1 ? await tx.query('SELECT organization,grade,class_name AS className FROM students WHERE training_id=?', [roundId]) : [];
        return buildAnalytics({
          results,
          roster,
          filters: valid
        });
      });
    }
  };
}
module.exports = {
  createAnalyticsService
};
