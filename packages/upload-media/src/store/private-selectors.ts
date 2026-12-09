import {
	type BatchId,
	type OperationType,
	type QueueItem,
	type QueueItemId,
	type State,
	type UploadWarning,
} from './types';
import { OPERATION_CONCURRENCY_LIMITS } from './constants';

/**
 * Returns all items currently being uploaded.
 *
 * @param state Upload state.
 *
 * @return Queue items.
 */
export function getAllItems( state: State ): QueueItem[] {
	return state.queue;
}

/**
 * Returns how many top-level items have been cancelled because they failed.
 *
 * Failed items are removed from the queue just like successful ones, so an
 * empty queue on its own says nothing about whether anything was uploaded.
 * This tally only ever grows: to learn how many items failed within a single
 * batch, read it when the batch starts and subtract that from its later value.
 *
 * @param state Upload state.
 *
 * @return Number of failed uploads since the editor loaded.
 */
export function getFailureCount( state: State ): number {
	return state.failureCount;
}

/**
 * Returns the uploads that succeeded without all of their sub-sizes.
 *
 * The list only ever grows, so consumers keep track of how many they have
 * already handled.
 *
 * @param state Upload state.
 *
 * @return Upload warnings since the editor loaded.
 */
export function getWarnings( state: State ): UploadWarning[] {
	return state.warnings;
}

/**
 * Returns a specific item given its unique ID.
 *
 * @param state Upload state.
 * @param id    Item ID.
 *
 * @return Queue item.
 */
export function getItem(
	state: State,
	id: QueueItemId
): QueueItem | undefined {
	return state.queue.find( ( item ) => item.id === id );
}

/**
 * Determines whether a batch has been successfully uploaded, given its unique ID.
 *
 * @param state   Upload state.
 * @param batchId Batch ID.
 *
 * @return Whether a batch has been uploaded.
 */
export function isBatchUploaded( state: State, batchId: BatchId ): boolean {
	const batchItems = state.queue.filter(
		( item ) => batchId === item.batchId
	);
	return batchItems.length === 0;
}

/**
 * Determines whether uploading is currently paused.
 *
 * @param state Upload state.
 *
 * @return Whether uploading is currently paused.
 */
export function isPaused( state: State ): boolean {
	return state.queueStatus === 'paused';
}

/**
 * Returns all cached blob URLs for a given item ID.
 *
 * @param state Upload state.
 * @param id    Item ID
 *
 * @return List of blob URLs.
 */
export function getBlobUrls( state: State, id: QueueItemId ): string[] {
	return state.blobUrls[ id ] || [];
}

/**
 * Returns the number of items currently running the given operation
 * (or any operation sharing its concurrency pool).
 *
 * @param state     Upload state.
 * @param operation Operation type to check.
 *
 * @return Number of active items in the operation's concurrency pool.
 */
export function getActiveCountForOperation(
	state: State,
	operation: OperationType
): number {
	const operations = OPERATION_CONCURRENCY_LIMITS[ operation ]
		?.operations ?? [ operation ];
	return state.queue.filter(
		( item ) =>
			item.currentOperation !== undefined &&
			operations.includes( item.currentOperation )
	).length;
}

/**
 * Returns items waiting for the given operation (or any operation sharing
 * its concurrency pool) to start.
 *
 * @param state     Upload state.
 * @param operation Operation type to check.
 *
 * @return Items pending for the operation's concurrency pool.
 */
export function getPendingItemsForOperation(
	state: State,
	operation: OperationType
): QueueItem[] {
	const operations = OPERATION_CONCURRENCY_LIMITS[ operation ]
		?.operations ?? [ operation ];
	return state.queue.filter( ( item ) => {
		const nextOperation = Array.isArray( item.operations?.[ 0 ] )
			? item.operations[ 0 ][ 0 ]
			: item.operations?.[ 0 ];
		return (
			nextOperation !== undefined &&
			operations.includes( nextOperation ) &&
			( item.currentOperation === undefined ||
				! operations.includes( item.currentOperation ) )
		);
	} );
}

/**
 * Checks whether a new instance of the given operation can start under its
 * configured concurrency limit.
 *
 * Operations without a configured limit in `OPERATION_CONCURRENCY_LIMITS`
 * are unconstrained and always return `true`.
 *
 * @param state     Upload state.
 * @param operation Operation type to check.
 *
 * @return Whether the operation can start immediately.
 */
export function canStartOperation(
	state: State,
	operation: OperationType
): boolean {
	const config = OPERATION_CONCURRENCY_LIMITS[ operation ];
	if ( ! config ) {
		return true;
	}
	const maxConcurrency =
		typeof config.maxConcurrency === 'function'
			? config.maxConcurrency( state )
			: config.maxConcurrency;
	return getActiveCountForOperation( state, operation ) < maxConcurrency;
}

/**
 * Returns items that failed with an error.
 *
 * @param state Upload state.
 *
 * @return Failed items.
 */
export function getFailedItems( state: State ): QueueItem[] {
	return state.queue.filter( ( item ) => item.error !== undefined );
}

/**
 * Returns true if any child items with the given parentId exist in the queue.
 *
 * @param state    Upload state.
 * @param parentId Parent item ID.
 *
 * @return Whether any child items with the given parentId exist in the queue.
 */
export function hasPendingItemsByParentId(
	state: State,
	parentId: QueueItemId
): boolean {
	return state.queue.some( ( item ) => item.parentId === parentId );
}

/**
 * Returns the progress of a specific item.
 *
 * @param state Upload state.
 * @param id    Item ID.
 *
 * @return Progress value (0-100), or undefined if item not found.
 */
export function getItemProgress(
	state: State,
	id: QueueItemId
): number | undefined {
	const item = state.queue.find( ( i ) => i.id === id );
	return item?.progress;
}
