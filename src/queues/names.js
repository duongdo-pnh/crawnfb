/** Tên queue — mỗi khâu pipeline 1 queue, nối tiếp nhau. */
export const QUEUES = Object.freeze({
  DISCOVER: 'discover',
  ENRICH: 'enrich',
  SCORE: 'score',
  DOWNLOAD: 'download',
  RESCAN: 'rescan', // re-scan định kỳ để đo tăng trưởng view (luật 24h)
});

export default QUEUES;
