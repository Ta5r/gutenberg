import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSelect } from '@wordpress/data';
import ExitOriginalPanel from '../exit-original-panel';

vi.mock( import( '@wordpress/data' ), async ( importOriginal ) => {
	const actual = await importOriginal();
	return {
		...actual,
		useSelect: vi.fn(),
	};
} );

describe( 'ExitOriginalPanel', () => {
	beforeEach( () => {
		vi.clearAllMocks();
	} );

	it( 'renders nothing when postType is not wp_template_part', () => {
		vi.mocked( useSelect ).mockReturnValue( {
			postType: 'post',
			onNavigateToPreviousEntityRecord: vi.fn(),
		} );

		const { container } = render( <ExitOriginalPanel /> );
		expect( container ).toBeEmptyDOMElement();
	} );

	it( 'renders nothing when onNavigateToPreviousEntityRecord is not defined', () => {
		vi.mocked( useSelect ).mockReturnValue( {
			postType: 'wp_template_part',
			onNavigateToPreviousEntityRecord: undefined,
		} );

		const { container } = render( <ExitOriginalPanel /> );
		expect( container ).toBeEmptyDOMElement();
	} );

	it( 'renders the "Exit original" button and navigates back on click', async () => {
		const user = userEvent.setup();
		const onNavigateToPreviousEntityRecord = vi.fn();

		vi.mocked( useSelect ).mockReturnValue( {
			postType: 'wp_template_part',
			onNavigateToPreviousEntityRecord,
		} );

		render( <ExitOriginalPanel /> );

		const button = screen.getByRole( 'button', {
			name: 'Exit original',
		} );
		expect( button ).toBeInTheDocument();

		await user.click( button );
		expect( onNavigateToPreviousEntityRecord ).toHaveBeenCalledTimes( 1 );
	} );
} );
