import { Button } from '@wordpress/components';
import { useSelect } from '@wordpress/data';
import { __ } from '@wordpress/i18n';
import { Stack } from '@wordpress/ui';
import PostPanelSection from '../post-panel-section';
import { store as editorStore } from '../../store';
import { TEMPLATE_PART_POST_TYPE } from '../../store/constants';

/**
 * Renders an "Exit original" button in the Document/Template Part sidebar
 * when editing a template part in an isolated context with a previous entity
 * record to return to.
 *
 * @return The exit panel component or null when not applicable.
 */
export default function ExitOriginalPanel() {
	const { postType, onNavigateToPreviousEntityRecord } = useSelect(
		( select ) => {
			const { getCurrentPostType, getEditorSettings } =
				select( editorStore );

			return {
				postType: getCurrentPostType(),
				onNavigateToPreviousEntityRecord:
					getEditorSettings().onNavigateToPreviousEntityRecord,
			};
		},
		[]
	);

	if (
		postType !== TEMPLATE_PART_POST_TYPE ||
		! onNavigateToPreviousEntityRecord
	) {
		return null;
	}

	return (
		<PostPanelSection className="editor-sidebar__exit-original">
			<Stack direction="column">
				<Button
					className="editor-sidebar__exit-original-button"
					__next40pxDefaultSize
					variant="secondary"
					onClick={ () =>
						( onNavigateToPreviousEntityRecord as () => void )()
					}
				>
					{ __( 'Exit original' ) }
				</Button>
			</Stack>
		</PostPanelSection>
	);
}
