import { describe, expect, it } from 'vitest';
import { getNavigationPath } from '../utils';

describe( 'getNavigationPath', () => {
	it( 'returns the pattern category list when navigating back from pattern-item with categoryId', () => {
		expect(
			getNavigationPath(
				{
					name: 'pattern-item',
					path: '/wp_block/123?canvas=edit&categoryId=featured',
					query: { categoryId: 'featured' },
				},
				'wp_block',
				false
			)
		).toBe( '/pattern?postType=wp_block&categoryId=featured' );
	} );

	it( 'returns All Patterns when navigating back from pattern-item without categoryId', () => {
		expect(
			getNavigationPath(
				{
					name: 'pattern-item',
					path: '/wp_block/123?canvas=edit',
				},
				'wp_block',
				false
			)
		).toBe( '/pattern?postType=wp_block' );
	} );

	it( 'returns the template part area list when navigating back from template-part-item with categoryId', () => {
		expect(
			getNavigationPath(
				{
					name: 'template-part-item',
					path: '/wp_template_part/theme//header?canvas=edit&categoryId=header',
					query: { categoryId: 'header' },
				},
				'wp_template_part',
				false
			)
		).toBe( '/pattern?postType=wp_template_part&categoryId=header' );
	} );

	it( 'returns All Template Parts when navigating back from template-part-item without categoryId', () => {
		expect(
			getNavigationPath(
				{
					name: 'template-part-item',
					path: '/wp_template_part/theme//header?canvas=edit',
				},
				'wp_template_part',
				false
			)
		).toBe( '/pattern?postType=wp_template_part' );
	} );

	it( 'returns list paths for page-item and template-item', () => {
		expect(
			getNavigationPath(
				{
					name: 'page-item',
					path: '/page/10?canvas=edit',
				},
				'page',
				false
			)
		).toBe( '/page' );

		expect(
			getNavigationPath(
				{
					name: 'template-item',
					path: '/wp_template/theme//single?canvas=edit',
				},
				'wp_template',
				false
			)
		).toBe( '/template' );
	} );
} );
