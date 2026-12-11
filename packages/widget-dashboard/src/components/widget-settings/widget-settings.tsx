import fastDeepEqual from 'fast-deep-equal/es6/index.js';
import { DataForm } from '@wordpress/dataviews';
import type { Field, Form } from '@wordpress/dataviews';
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';
import { __ } from '@wordpress/i18n';
// Dashboard is still experimental.
import {
	// eslint-disable-next-line @wordpress/use-recommended-components
	Button,
	// eslint-disable-next-line @wordpress/use-recommended-components
	Drawer,
} from '@wordpress/ui';
import { useDashboardInternalContext } from '../../context/dashboard-context';
import { useDashboardUIContext } from '../../context/ui-context';
import { getWidgetSettingsTitle } from './utils';
import styles from './widget-settings.module.css';
import type { WidgetAttributeValues } from '../../types';

/**
 * Side drawer that edits one instance's attributes, mounted once at the
 * dashboard root. It resolves the active instance from `settingsWidgetUuid`
 * in the UI context (set by the per-instance settings trigger), renders the
 * type's declarative `attributes` through `DataForm`, and enters from the
 * inline-end edge.
 *
 * Edits write to the staging layer, so they preview live behind the drawer
 * and are published on Save or reverted on any other exit. Available in
 * normal mode only; the settings entry point is hidden while the layout is
 * being edited.
 */
export function WidgetSettings(): React.ReactNode {
	const {
		layout,
		committedLayout,
		onLayoutChange,
		widgetTypes,
		commitScopedAttributes,
		revertScopedAttributes,
		canPerform,
	} = useDashboardInternalContext();
	const { settingsWidgetUuid, setSettingsWidgetUuid } =
		useDashboardUIContext();

	// Track which attribute keys were edited inside the drawer so Save and
	// Cancel only touch the drawer's own draft and never commit or discard
	// concurrent inline auto-save edits.
	const draftKeysRef = useRef< Map< string, Set< string > > >( new Map() );
	const [ draftVersion, setDraftVersion ] = useState( 0 );

	// A trigger composed by the host can ask for any instance; the surface
	// itself checks the policy, so a denied `edit` never opens it.
	const requestedWidget = settingsWidgetUuid
		? layout.find( ( instance ) => instance.uuid === settingsWidgetUuid )
		: undefined;
	const open =
		!! requestedWidget &&
		canPerform( {
			operation: 'edit',
			widget: requestedWidget,
			widgetType: widgetTypes.find(
				( type ) => type.name === requestedWidget.type
			),
		} );

	// Keep the last opened instance resolved while the drawer animates
	// closed so its form and title don't blank out mid-transition. While
	// open the live `settingsWidgetUuid` wins, so opening shows no stale
	// frame.
	const [ lastWidgetUuid, setLastWidgetUuid ] = useState< string | null >(
		settingsWidgetUuid
	);
	useEffect( () => {
		if ( settingsWidgetUuid ) {
			setLastWidgetUuid( settingsWidgetUuid );
		}
	}, [ settingsWidgetUuid ] );

	const activeUuid = settingsWidgetUuid ?? lastWidgetUuid;
	const widget = activeUuid
		? layout.find( ( instance ) => instance.uuid === activeUuid )
		: undefined;
	const widgetType = widget
		? widgetTypes.find( ( type ) => type.name === widget.type )
		: undefined;

	const fields = useMemo< Field< WidgetAttributeValues >[] >(
		() =>
			( widgetType?.attributes ??
				[] ) as Field< WidgetAttributeValues >[],
		[ widgetType?.attributes ]
	);

	const form = useMemo< Form >(
		() => ( {
			layout: { type: 'regular', labelPosition: 'top' },
			fields: fields.map( ( field ) => field.id ),
		} ),
		[ fields ]
	);

	const handleChange = useCallback(
		( edits: Record< string, unknown > ) => {
			if ( ! widget ) {
				return;
			}
			const editKeys = Object.keys( edits );
			if ( editKeys.length > 0 ) {
				let keys = draftKeysRef.current.get( widget.uuid );
				if ( ! keys ) {
					keys = new Set();
					draftKeysRef.current.set( widget.uuid, keys );
				}
				for ( const key of editKeys ) {
					keys.add( key );
				}
				setDraftVersion( ( v ) => v + 1 );
			}
			onLayoutChange(
				layout.map( ( instance ) =>
					instance.uuid === widget.uuid
						? {
								...instance,
								attributes: {
									...( instance.attributes as object ),
									...edits,
								},
							}
						: instance
				)
			);
		},
		[ layout, onLayoutChange, widget ]
	);

	const hasDrawerChanges = useMemo( () => {
		// Re-evaluate whenever the drawer records new edited keys.
		void draftVersion;
		if ( ! widget ) {
			return false;
		}
		const keys = draftKeysRef.current.get( widget.uuid );
		if ( ! keys || keys.size === 0 ) {
			return false;
		}
		const committedWidget = committedLayout.find(
			( instance ) => instance.uuid === widget.uuid
		);
		const committedAttrs = ( committedWidget?.attributes ?? {} ) as Record<
			string,
			unknown
		>;
		const stagedAttrs = ( widget.attributes ?? {} ) as Record<
			string,
			unknown
		>;
		for ( const key of keys ) {
			if (
				! fastDeepEqual( committedAttrs[ key ], stagedAttrs[ key ] )
			) {
				return true;
			}
		}
		return false;
	}, [ draftVersion, widget, committedLayout ] );

	const clearAndRevertDraft = useCallback(
		( uuid?: string | null ) => {
			const targetUuid = uuid ?? activeUuid;
			if ( ! targetUuid ) {
				return;
			}
			const keys = draftKeysRef.current.get( targetUuid );
			if ( keys && keys.size > 0 ) {
				const attributes = Array.from( keys );
				draftKeysRef.current.delete( targetUuid );
				setDraftVersion( ( v ) => v + 1 );
				revertScopedAttributes( { uuid: targetUuid, attributes } );
			}
		},
		[ activeUuid, revertScopedAttributes ]
	);

	const close = useCallback(
		() => setSettingsWidgetUuid( null ),
		[ setSettingsWidgetUuid ]
	);

	const handleSave = useCallback( () => {
		if ( widget ) {
			const keys = draftKeysRef.current.get( widget.uuid );
			if ( keys && keys.size > 0 ) {
				const attributes = Array.from( keys );
				draftKeysRef.current.delete( widget.uuid );
				setDraftVersion( ( v ) => v + 1 );
				commitScopedAttributes( { uuid: widget.uuid, attributes } );
			}
		}
		close();
	}, [ widget, commitScopedAttributes, close ] );

	const handleOpenChange = useCallback(
		( nextOpen: boolean ) => {
			// Any path out of the drawer other than Save discards only the
			// drawer's own staged edits.
			if ( ! nextOpen ) {
				clearAndRevertDraft();
				close();
			}
		},
		[ clearAndRevertDraft, close ]
	);

	// When the drawer closes externally (e.g. toggle button re-click or
	// switching to another widget), discard any unsaved draft for the
	// previously open widget.
	const prevSettingsUuidRef = useRef< string | null >( settingsWidgetUuid );
	useEffect( () => {
		const prevUuid = prevSettingsUuidRef.current;
		prevSettingsUuidRef.current = settingsWidgetUuid;
		if ( prevUuid && prevUuid !== settingsWidgetUuid ) {
			clearAndRevertDraft( prevUuid );
		}
	}, [ settingsWidgetUuid, clearAndRevertDraft ] );

	// A denied `edit` closes the surface by prop, outside `handleOpenChange`.
	// Discard its staged edits the same way, so a later grant reopens clean.
	useEffect( () => {
		if ( requestedWidget && ! open ) {
			clearAndRevertDraft( requestedWidget.uuid );
			close();
		}
	}, [ requestedWidget, open, clearAndRevertDraft, close ] );

	const hasForm = !! widget && !! widgetType && fields.length > 0;

	if ( ! hasForm ) {
		return null;
	}

	const title = getWidgetSettingsTitle( widgetType );
	const data = ( widget?.attributes ??
		widgetType?.example?.attributes ??
		{} ) as WidgetAttributeValues;

	return (
		<Drawer.Root
			open={ open }
			onOpenChange={ handleOpenChange }
			swipeDirection="right"
			modal={ false }
			disablePointerDismissal
		>
			<Drawer.Popup size="medium" className={ styles.popup }>
				<Drawer.Header>
					<Drawer.Title>{ title }</Drawer.Title>
					<Drawer.CloseIconButton />
				</Drawer.Header>

				<Drawer.Content>
					<DataForm< WidgetAttributeValues >
						data={ data }
						fields={ fields }
						form={ form }
						onChange={ handleChange }
					/>
				</Drawer.Content>

				<Drawer.Footer>
					<Button
						variant="minimal"
						tone="brand"
						size="compact"
						onClick={ () => handleOpenChange( false ) }
					>
						{ __( 'Cancel' ) }
					</Button>
					<Button
						variant="solid"
						tone="brand"
						size="compact"
						onClick={ handleSave }
						disabled={ ! hasDrawerChanges }
					>
						{ __( 'Save' ) }
					</Button>
				</Drawer.Footer>
			</Drawer.Popup>
		</Drawer.Root>
	);
}
