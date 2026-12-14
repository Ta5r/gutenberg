import { addQueryArgs } from '@wordpress/url';
import type { EditorLocation } from './types';

function getListPathForPostType( postType: string, categoryId?: string ) {
	switch ( postType ) {
		case 'navigation':
			return '/navigation';
		case 'wp_block':
			return addQueryArgs( '/pattern', {
				postType: 'wp_block',
				...( categoryId ? { categoryId } : {} ),
			} );
		case 'wp_template_part':
			return addQueryArgs( '/pattern', {
				postType: 'wp_template_part',
				...( categoryId ? { categoryId } : {} ),
			} );
		case 'wp_template':
			return '/template';
		case 'page':
			return '/page';
		case 'post':
			return '/';
	}
	throw 'Unknown post type';
}

/**
 * Resolves the Site Editor navigation path when clicking the Back button
 * from the editor canvas.
 *
 * @param location      Current router location.
 * @param postType      Edited entity post type.
 * @param showStylebook Whether the Style Book preview is open.
 * @return Target path for `history.navigate()`.
 */
export function getNavigationPath(
	location: EditorLocation,
	postType: string,
	showStylebook: boolean
) {
	const { path, name, query } = location;
	if (
		[
			'pattern-item',
			'template-part-item',
			'page-item',
			'template-item',
		].includes( name )
	) {
		return getListPathForPostType( postType, query?.categoryId );
	}
	// Keep the style book open when leaving the editor on the styles route.
	return addQueryArgs( path, {
		canvas: undefined,
		revision: undefined,
		preview: name === 'styles' && showStylebook ? 'stylebook' : undefined,
	} );
}
