import { OperationType, type State } from './types';

export const STORE_NAME = 'core/upload-media';

/**
 * Default maximum number of concurrent uploads.
 */
export const DEFAULT_MAX_CONCURRENT_UPLOADS = 5;

/**
 * Default maximum number of concurrent image processing operations.
 *
 * Image processing (VIPS WASM) is significantly more memory-intensive
 * than network uploads. Each operation can consume 50-100MB+ of memory
 * for large images. A lower limit prevents out-of-memory crashes when
 * uploading many images at once.
 */
export const DEFAULT_MAX_CONCURRENT_IMAGE_PROCESSING = 2;

/**
 * Default maximum number of concurrent video processing operations.
 *
 * GIF-to-video conversion is memory-intensive (WebCodecs encode), so
 * only one transcoding operation runs at a time.
 */
export const DEFAULT_MAX_CONCURRENT_VIDEO_PROCESSING = 1;

/**
 * Configuration for an operation concurrency pool.
 */
export interface ConcurrencyLimitConfig {
	/**
	 * Operations that share this concurrency pool.
	 * Active and pending items across any operation in this list
	 * count toward the same limit.
	 */
	operations: readonly OperationType[];
	/**
	 * Maximum number of concurrent operations allowed, or a selector
	 * returning the limit from store state.
	 */
	maxConcurrency: number | ( ( state: State ) => number );
}

/**
 * Per-operation concurrency limits, keyed by OperationType.
 *
 * Operations that share a pool reference the same config object so
 * active-count and pending-item lookups treat them as a single group.
 * Operations omitted from this map have no concurrency limit.
 */
export const OPERATION_CONCURRENCY_LIMITS: Partial<
	Record< OperationType, ConcurrencyLimitConfig >
> = ( () => {
	const upload: ConcurrencyLimitConfig = {
		operations: [ OperationType.Upload ],
		maxConcurrency: ( state ) => state.settings.maxConcurrentUploads,
	};

	const imageProcessing: ConcurrencyLimitConfig = {
		operations: [ OperationType.ResizeCrop, OperationType.Rotate ],
		maxConcurrency: ( state ) =>
			state.settings.maxConcurrentImageProcessing,
	};

	const videoProcessing: ConcurrencyLimitConfig = {
		operations: [ OperationType.TranscodeGif ],
		maxConcurrency: DEFAULT_MAX_CONCURRENT_VIDEO_PROCESSING,
	};

	return {
		[ OperationType.Upload ]: upload,
		[ OperationType.ResizeCrop ]: imageProcessing,
		[ OperationType.Rotate ]: imageProcessing,
		[ OperationType.TranscodeGif ]: videoProcessing,
	};
} )();

/**
 * Default automatic retry behavior for failed uploads.
 *
 * Four total attempts (initial + 3 retries) with exponential backoff:
 * ~1s, then ~2s, capped at 30s. The jitter factor adds randomness to
 * the delay so simultaneous failures do not retry in lockstep.
 */
export const DEFAULT_RETRY_SETTINGS = {
	maxRetryAttempts: 3,
	initialRetryDelayMs: 1000,
	maxRetryDelayMs: 30000,
	backoffMultiplier: 2,
	retryJitter: 0.1,
} as const;

/**
 * MIME types supported by client-side media processing.
 *
 * These are the image formats that can be processed using
 * WebAssembly-based vips in the browser.
 */
export const CLIENT_SIDE_SUPPORTED_MIME_TYPES: readonly string[] = [
	'image/jpeg',
	'image/png',
	'image/gif',
	'image/webp',
	'image/avif',
] as const;

/**
 * HEIC/HEIF MIME types.
 *
 * These formats use the HEVC codec which has patent/licensing restrictions.
 * Instead of shipping our own decoder, the client falls back to the browser's
 * native createImageBitmap() which leverages OS/browser-licensed HEVC codecs.
 */
export const HEIC_MIME_TYPES: readonly string[] = [
	'image/heic',
	'image/heif',
] as const;
