import { RawVideo } from '../models/RawVideo.js';

/**
 * Chống trùng theo videoId. Idempotent: chạy lại không tạo bản ghi mới.
 *
 * upsertDiscovered: tạo mới ở status 'discovered', hoặc bỏ qua nếu đã tồn tại.
 * Trả về { video, isNew }.
 */
export async function upsertDiscovered(partial) {
  const { videoId } = partial;
  if (!videoId) throw new Error('upsertDiscovered: thiếu videoId');

  const existing = await RawVideo.findOne({ videoId });
  if (existing) return { video: existing, isNew: false };

  try {
    const video = await RawVideo.create({
      platform: 'facebook',
      status: 'discovered',
      crawledAt: new Date(),
      ...partial,
    });
    return { video, isNew: true };
  } catch (err) {
    if (err.code === 11000) {
      // Race: bản ghi vừa được tạo bởi job khác -> coi như đã tồn tại.
      return { video: await RawVideo.findOne({ videoId }), isNew: false };
    }
    throw err;
  }
}

export async function isKnown(videoId) {
  return Boolean(await RawVideo.exists({ videoId }));
}

export async function patchVideo(videoId, update) {
  return RawVideo.findOneAndUpdate({ videoId }, { $set: update }, { new: true });
}

export default { upsertDiscovered, isKnown, patchVideo };
