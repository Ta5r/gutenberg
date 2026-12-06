import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest';
import warning from '@wordpress/warning';
import { type Block } from '@wordpress/blocks';
import {
	RichTextData,
	registerFormatType,
	unregisterFormatType,
} from '@wordpress/rich-text';
import { updateFootnotesFromMeta } from '../';
import getFootnotesOrder from '../get-footnotes-order';

// The real implementation logs once per distinct message, which would make
// per-case assertions depend on the order the cases run in.
vi.mock( import( '@wordpress/warning' ) );

// Lets a test set the footnotes the blocks reference without building blocks.
vi.mock( import( '../get-footnotes-order' ), async ( importOriginal ) => {
	const actual = await importOriginal();
	return { default: vi.fn( actual.default ) };
} );

vi.mock( import( '../get-rich-text-values-cached' ), () => ( {
	default: vi.fn( ( block: Block ) =>
		block?.attributes?.content
			? [ block.attributes.content as RichTextData ]
			: []
	),
} ) );

describe( 'updateFootnotesFromMeta', () => {
	const blocks: Array< Block > = [];

	beforeEach( () => {
		vi.mocked( warning ).mockClear();
	} );

	it( 'returns the blocks untouched when there is no meta', () => {
		expect( updateFootnotesFromMeta( blocks, undefined ) ).toEqual( {
			blocks,
		} );
	} );

	it( 'returns the blocks untouched when the meta is not registered', () => {
		expect( updateFootnotesFromMeta( blocks, {} ) ).toEqual( { blocks } );
	} );

	it( 'accepts an empty footnotes array without warning', () => {
		expect(
			updateFootnotesFromMeta( blocks, { footnotes: '[]' } )
		).toEqual( { blocks } );
		expect( warning ).not.toHaveBeenCalled();
	} );

	describe( 'meta this code did not write', () => {
		// Each of these threw before being guarded, inside a store subscriber
		// where no error boundary catches it, so the user's edit was dropped
		// and the post silently stopped saving.
		it.each( [
			[ 'valid JSON holding null', 'null' ],
			[ 'valid JSON holding a number', '5' ],
			[ 'valid JSON holding an object', '{"a":1}' ],
			[ 'valid JSON holding a string', '"footnotes"' ],
			[ 'malformed JSON', '{' ],
			[ 'a truncated array', '[{"id":"a","content":"x"' ],
			[ 'not JSON at all', 'footnotes' ],
			[ 'an array holding null', '[null]' ],
			[ 'an array holding a string', '["text"]' ],
		] )( 'does not throw on %s', ( _label, footnotes ) => {
			expect( () =>
				updateFootnotesFromMeta( blocks, { footnotes } )
			).not.toThrow();
			expect( warning ).toHaveBeenCalled();
		} );

		it( 'keeps the footnotes around an item that is not a footnote', () => {
			// A new order makes the meta be written again.
			vi.mocked( getFootnotesOrder ).mockReturnValueOnce( [ 'b', 'a' ] );

			const { meta } = updateFootnotesFromMeta( blocks, {
				footnotes:
					'[{"id":"a","content":"A"},null,{"id":"b","content":"B"}]',
			} );

			expect( JSON.parse( meta?.footnotes as string ) ).toEqual( [
				{ id: 'b', content: 'B' },
				{ id: 'a', content: 'A' },
			] );
		} );

		it( 'treats an unreadable value as no footnotes', () => {
			expect(
				updateFootnotesFromMeta( blocks, { footnotes: 'null' } )
			).toEqual( { blocks } );
		} );
	} );

	describe( 'reused footnote references', () => {
		beforeAll( () => {
			registerFormatType( 'core/footnote', {
				title: 'Footnote',
				tagName: 'sup',
				className: 'fn',
				attributes: {
					'data-fn': 'data-fn',
				},
				interactive: true,
				contentEditable: false,
			} );
		} );

		afterAll( () => {
			unregisterFormatType( 'core/footnote' );
		} );

		it( 'deduplicates repeated footnote references in getFootnotesOrder', () => {
			const repeatedBlocks = [
				{
					clientId: '1',
					name: 'core/paragraph',
					isValid: true,
					attributes: {
						content: RichTextData.fromHTMLString(
							'First <sup data-fn="fn-a" class="fn"><a href="#fn-a" id="fn-a-link">1</a></sup> and second <sup data-fn="fn-b" class="fn"><a href="#fn-b" id="fn-b-link">2</a></sup>.'
						),
					},
					innerBlocks: [],
				},
				{
					clientId: '2',
					name: 'core/paragraph',
					isValid: true,
					attributes: {
						content: RichTextData.fromHTMLString(
							'Reused <sup data-fn="fn-a" class="fn"><a href="#fn-a" id="fn-a-link">1</a></sup>.'
						),
					},
					innerBlocks: [],
				},
			] as unknown as Array< Block >;

			expect( getFootnotesOrder( repeatedBlocks ) ).toEqual( [
				'fn-a',
				'fn-b',
			] );
		} );

		it( 'keeps a single meta entry when the same footnote is referenced multiple times', () => {
			vi.mocked( getFootnotesOrder ).mockReturnValueOnce( [
				'fn-a',
				'fn-b',
				'fn-a',
			] );

			const result = updateFootnotesFromMeta(
				[
					{
						clientId: '1',
						name: 'core/paragraph',
						isValid: true,
						attributes: {
							content:
								'One <sup data-fn="fn-b" class="fn"><a href="#fn-b" id="fn-b-link">1</a></sup>',
						},
						innerBlocks: [],
					},
					{
						clientId: '2',
						name: 'core/paragraph',
						isValid: true,
						attributes: {
							content:
								'Two <sup data-fn="fn-a" class="fn"><a href="#fn-a" id="fn-a-link">2</a></sup> and <sup data-fn="fn-a" class="fn"><a href="#fn-a" id="fn-a-link">2</a></sup>',
						},
						innerBlocks: [],
					},
				] as unknown as Array< Block >,
				{
					footnotes: JSON.stringify( [
						{ id: 'fn-b', content: 'Source B' },
						{ id: 'fn-a', content: 'Source A' },
					] ),
				}
			);

			expect( JSON.parse( result.meta?.footnotes as string ) ).toEqual( [
				{ id: 'fn-a', content: 'Source A' },
				{ id: 'fn-b', content: 'Source B' },
			] );
			expect( result.blocks[ 0 ].attributes.content ).toContain( '>2<' );
			expect( result.blocks[ 1 ].attributes.content ).toContain(
				'>1</a></sup> and <sup data-fn="fn-a" class="fn"><a href="#fn-a" id="fn-a-link">1</a></sup>'
			);
		} );
	} );
} );
