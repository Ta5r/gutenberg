import type { DataRegistry } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';

const ATTACHMENT_ENTITY_SELECTORS = [
	'getEntityRecords',
	'getEntityRecord',
] as const;

/**
 * Invalidates every cached `getEntityRecords` and `getEntityRecord` resolution
 * for the `attachment` post type, so components listing media (e.g. the
 * Gallery block's dynamic mode) and components reading a single attachment
 * (e.g. the Site Logo block on the canvas) re-resolve against the server after
 * an upload or in-place media crop/edit.
 *
 * `invalidateResolution` only clears the exact query passed to it — on a
 * paginated grid, page 1 (where a new upload lands) would stay stale — while
 * `invalidateResolutionForStoreSelector` clears every resolution for that
 * selector, unrelated entity types included. This walks the cached resolutions
 * and invalidates only the `['postType', 'attachment', …]` entries.
 *
 * @param registry A `@wordpress/data` registry (`useRegistry()`), or the
 *                 default-registry `{ select, dispatch }` exports.
 */
export function invalidateAttachmentResolutions(
	registry: Pick< DataRegistry, 'select' | 'dispatch' >
) {
	const resolvers = registry.select( coreStore ).getCachedResolvers();

	for ( const selectorName of ATTACHMENT_ENTITY_SELECTORS ) {
		// getCachedResolvers() is typed as Record<string, unknown> but the values
		// are EquivalentKeyMap instances (Map-like). Cast the same way the
		// resolvers-cache-middleware does internally.
		const cachedResolutions = resolvers[ selectorName ] as
			Map< string[], { status: string } > | undefined;

		cachedResolutions?.forEach( ( _value, args ) => {
			if ( args[ 0 ] === 'postType' && args[ 1 ] === 'attachment' ) {
				registry
					.dispatch( coreStore )
					.invalidateResolution( selectorName, args );
			}
		} );
	}
}
