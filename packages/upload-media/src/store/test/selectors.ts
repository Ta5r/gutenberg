import { describe, expect, it, vi } from 'vitest';
import * as privateSelectors from '../private-selectors';
import {
	getItems,
	isUploading,
	isUploadingById,
	isUploadingByUrl,
} from '../selectors';
import {
	canStartOperation,
	getActiveCountForOperation,
	getFailureCount,
	getWarnings,
	getFailedItems,
	getItemProgress,
	getPendingItemsForOperation,
	hasPendingItemsByParentId,
} from '../private-selectors';
import {
	ItemStatus,
	OperationType,
	type QueueItem,
	type State,
} from '../types';

describe( 'selectors', () => {
	describe( 'getFailureCount', () => {
		it( 'should return the number of failed uploads', () => {
			const state: State = {
				queue: [],
				queueStatus: 'active',
				failureCount: 3,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect( getFailureCount( state ) ).toBe( 3 );
		} );
	} );

	describe( 'getWarnings', () => {
		it( 'should return the upload warnings', () => {
			const warnings = [
				{ id: '1', code: 'GENERAL', message: 'Missing sizes' },
			];
			const state: State = {
				queue: [],
				queueStatus: 'active',
				failureCount: 0,
				warnings,
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect( getWarnings( state ) ).toBe( warnings );
		} );
	} );

	describe( 'getItems', () => {
		it( 'should return empty array by default', () => {
			const state: State = {
				queue: [],
				queueStatus: 'paused',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect( getItems( state ) ).toHaveLength( 0 );
		} );
	} );

	describe( 'isUploading', () => {
		it( 'should return true if there are items in the pipeline', () => {
			const state: State = {
				queue: [
					{
						status: ItemStatus.Processing,
					},
					{
						status: ItemStatus.Processing,
					},
					{
						status: ItemStatus.Paused,
					},
				] as QueueItem[],
				queueStatus: 'paused',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect( isUploading( state ) ).toBe( true );
		} );
	} );

	describe( 'isUploadingByUrl', () => {
		it( 'should return true if there are items in the pipeline', () => {
			const state: State = {
				queue: [
					{
						status: ItemStatus.Processing,
						attachment: {
							url: 'https://example.com/one.jpeg',
						},
					},
					{
						status: ItemStatus.Processing,
					},
				] as QueueItem[],
				queueStatus: 'paused',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect(
				isUploadingByUrl( state, 'https://example.com/one.jpeg' )
			).toBe( true );
			expect(
				isUploadingByUrl( state, 'https://example.com/three.jpeg' )
			).toBe( false );
		} );
	} );

	describe( 'isUploadingById', () => {
		it( 'should return true if there are items in the pipeline', () => {
			const state: State = {
				queue: [
					{
						status: ItemStatus.Processing,
						attachment: {
							id: 123,
						},
					},
				] as QueueItem[],
				queueStatus: 'paused',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect( isUploadingById( state, 123 ) ).toBe( true );
			expect( isUploadingById( state, 789 ) ).toBe( false );
		} );
	} );

	describe( 'getActiveCountForOperation', () => {
		it( 'should return the count of items currently uploading', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						status: ItemStatus.Processing,
						currentOperation: OperationType.Upload,
					},
					{
						id: '2',
						status: ItemStatus.Processing,
						currentOperation: OperationType.Prepare,
					},
					{
						id: '3',
						status: ItemStatus.Processing,
						currentOperation: OperationType.Upload,
					},
				] as QueueItem[],
				queueStatus: 'active',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect(
				getActiveCountForOperation( state, OperationType.Upload )
			).toBe( 2 );
		} );

		it( 'should count items across shared image processing operations (ResizeCrop and Rotate)', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						status: ItemStatus.Processing,
						currentOperation: OperationType.ResizeCrop,
					},
					{
						id: '2',
						status: ItemStatus.Processing,
						currentOperation: OperationType.Upload,
					},
					{
						id: '3',
						status: ItemStatus.Processing,
						currentOperation: OperationType.Rotate,
					},
					{
						id: '4',
						status: ItemStatus.Processing,
						currentOperation: OperationType.Prepare,
					},
				] as QueueItem[],
				queueStatus: 'active',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect(
				getActiveCountForOperation( state, OperationType.ResizeCrop )
			).toBe( 2 );
			expect(
				getActiveCountForOperation( state, OperationType.Rotate )
			).toBe( 2 );
		} );

		it( 'should return 0 when no image processing is active', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						status: ItemStatus.Processing,
						currentOperation: OperationType.Upload,
					},
				] as QueueItem[],
				queueStatus: 'active',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect(
				getActiveCountForOperation( state, OperationType.ResizeCrop )
			).toBe( 0 );
		} );

		it( 'should count items transcoding a GIF for TranscodeGif', () => {
			const state = {
				queue: [
					{ currentOperation: OperationType.TranscodeGif },
					{ currentOperation: OperationType.Upload },
					{ currentOperation: OperationType.TranscodeGif },
				],
			} as never;
			expect(
				getActiveCountForOperation( state, OperationType.TranscodeGif )
			).toBe( 2 );
		} );
	} );

	describe( 'getPendingItemsForOperation', () => {
		it( 'should return items waiting for upload', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						status: ItemStatus.Processing,
						operations: [ OperationType.Upload ],
						currentOperation: undefined,
					},
					{
						id: '2',
						status: ItemStatus.Processing,
						operations: [ OperationType.Upload ],
						currentOperation: OperationType.Upload,
					},
				] as QueueItem[],
				queueStatus: 'active',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			const pending = getPendingItemsForOperation(
				state,
				OperationType.Upload
			);
			expect( pending ).toHaveLength( 1 );
			expect( pending[ 0 ].id ).toBe( '1' );
		} );

		it( 'should return items waiting for image processing (ResizeCrop or Rotate)', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						status: ItemStatus.Processing,
						operations: [
							[
								OperationType.ResizeCrop,
								{
									resize: {
										width: 150,
										height: 150,
									},
								},
							],
						],
						currentOperation: undefined,
					},
					{
						id: '2',
						status: ItemStatus.Processing,
						operations: [
							[
								OperationType.ResizeCrop,
								{
									resize: {
										width: 300,
										height: 300,
									},
								},
							],
						],
						currentOperation: OperationType.ResizeCrop,
					},
					{
						id: '3',
						status: ItemStatus.Processing,
						operations: [ OperationType.Upload ],
						currentOperation: undefined,
					},
					{
						id: '4',
						status: ItemStatus.Processing,
						operations: [
							[ OperationType.Rotate, { orientation: 6 } ],
						],
						currentOperation: undefined,
					},
				] as QueueItem[],
				queueStatus: 'active',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			const pendingFromResize = getPendingItemsForOperation(
				state,
				OperationType.ResizeCrop
			);
			expect( pendingFromResize ).toHaveLength( 2 );
			expect( pendingFromResize.map( ( item ) => item.id ) ).toEqual( [
				'1',
				'4',
			] );

			const pendingFromRotate = getPendingItemsForOperation(
				state,
				OperationType.Rotate
			);
			expect( pendingFromRotate ).toHaveLength( 2 );
		} );

		it( 'should return items whose next op is TranscodeGif', () => {
			const state = {
				queue: [
					{
						operations: [ OperationType.TranscodeGif ],
						currentOperation: undefined,
					},
					{
						operations: [ OperationType.Upload ],
						currentOperation: undefined,
					},
				],
			} as never;
			expect(
				getPendingItemsForOperation( state, OperationType.TranscodeGif )
			).toHaveLength( 1 );
		} );
	} );

	describe( 'canStartOperation', () => {
		it( 'should respect state settings for Upload concurrency', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						status: ItemStatus.Processing,
						currentOperation: OperationType.Upload,
					},
					{
						id: '2',
						status: ItemStatus.Processing,
						currentOperation: OperationType.Upload,
					},
				] as QueueItem[],
				queueStatus: 'active',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 2,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect( canStartOperation( state, OperationType.Upload ) ).toBe(
				false
			);

			const higherLimitState: State = {
				...state,
				settings: {
					...state.settings,
					maxConcurrentUploads: 3,
				},
			};
			expect(
				canStartOperation( higherLimitState, OperationType.Upload )
			).toBe( true );
		} );

		it( 'should enforce shared concurrency limit across ResizeCrop and Rotate', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						status: ItemStatus.Processing,
						currentOperation: OperationType.ResizeCrop,
					},
					{
						id: '2',
						status: ItemStatus.Processing,
						currentOperation: OperationType.Rotate,
					},
				] as QueueItem[],
				queueStatus: 'active',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect( canStartOperation( state, OperationType.ResizeCrop ) ).toBe(
				false
			);
			expect( canStartOperation( state, OperationType.Rotate ) ).toBe(
				false
			);
		} );

		it( 'should enforce static concurrency limit of 1 for TranscodeGif', () => {
			const emptyState = {
				queue: [],
			} as never;
			expect(
				canStartOperation( emptyState, OperationType.TranscodeGif )
			).toBe( true );

			const activeState = {
				queue: [ { currentOperation: OperationType.TranscodeGif } ],
			} as never;
			expect(
				canStartOperation( activeState, OperationType.TranscodeGif )
			).toBe( false );
		} );

		it( 'should always return true for operations without a concurrency limit', () => {
			const state = {
				queue: [
					{ currentOperation: OperationType.Prepare },
					{ currentOperation: OperationType.Prepare },
					{ currentOperation: OperationType.Prepare },
				],
			} as never;
			expect( canStartOperation( state, OperationType.Prepare ) ).toBe(
				true
			);
		} );
	} );

	describe( 'getFailedItems', () => {
		it( 'should return items with errors', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						status: ItemStatus.Processing,
						error: new Error( 'Upload failed' ),
					},
					{
						id: '2',
						status: ItemStatus.Processing,
					},
					{
						id: '3',
						status: ItemStatus.Processing,
						error: new Error( 'Network error' ),
					},
				] as QueueItem[],
				queueStatus: 'active',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			const failed = getFailedItems( state );
			expect( failed ).toHaveLength( 2 );
			expect( failed[ 0 ].id ).toBe( '1' );
			expect( failed[ 1 ].id ).toBe( '3' );
		} );
	} );

	describe( 'getItemProgress', () => {
		it( 'should return the progress of a specific item', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						status: ItemStatus.Processing,
						progress: 50,
					},
					{
						id: '2',
						status: ItemStatus.Processing,
						progress: 75,
					},
				] as QueueItem[],
				queueStatus: 'active',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect( getItemProgress( state, '1' ) ).toBe( 50 );
			expect( getItemProgress( state, '2' ) ).toBe( 75 );
			expect( getItemProgress( state, '999' ) ).toBeUndefined();
		} );
	} );

	describe( 'removed selectors', () => {
		it( 'isUploadingToPost is no longer exported', () => {
			expect( privateSelectors ).not.toHaveProperty(
				'isUploadingToPost'
			);
		} );

		it( 'getPausedUploadForPost is no longer exported', () => {
			expect( privateSelectors ).not.toHaveProperty(
				'getPausedUploadForPost'
			);
		} );
	} );

	describe( 'hasPendingItemsByParentId', () => {
		it( 'should return true if there are items with matching parent ID', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						parentId: 'parent-1',
						status: ItemStatus.Processing,
					},
					{
						id: '2',
						status: ItemStatus.Processing,
					},
				] as QueueItem[],
				queueStatus: 'paused',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect( hasPendingItemsByParentId( state, 'parent-1' ) ).toBe(
				true
			);
			expect( hasPendingItemsByParentId( state, 'parent-2' ) ).toBe(
				false
			);
		} );

		it( 'should return false if no items have a parent ID', () => {
			const state: State = {
				queue: [
					{
						id: '1',
						status: ItemStatus.Processing,
					},
				] as QueueItem[],
				queueStatus: 'paused',
				failureCount: 0,
				warnings: [],
				blobUrls: {},
				settings: {
					mediaUpload: vi.fn(),
					maxConcurrentUploads: 5,
					maxConcurrentImageProcessing: 2,
				},
			};

			expect( hasPendingItemsByParentId( state, 'parent-1' ) ).toBe(
				false
			);
		} );
	} );
} );
