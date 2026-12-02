<?php
/**
 * Página de ajustes en WP Admin: Ajustes → Solicitud de Ruralidad.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'RURALIDAD_SOLICITUD_OPTION_KEY', 'ruralidad_solicitud_settings' );

/**
 * Devuelve las opciones guardadas con valores por defecto verificados.
 *
 * @return array<string,string>
 */
function ruralidad_solicitud_get_options() {
	$defaults = array(
		'api_base_url'   => 'http://divulgacion.ine.gob.ve/api/v1',
		'form_slug'      => 'solicitud-ruralidad',
		'dpt_short_code' => 'LbSczxHwXc',
		'dpt_root_id'    => 'entity-c65f62ac-40ec-48fc-a6af-ec667b2bd48d',
	);

	$stored = get_option( RURALIDAD_SOLICITUD_OPTION_KEY, array() );
	if ( ! is_array( $stored ) ) {
		$stored = array();
	}

	return wp_parse_args( $stored, $defaults );
}

/**
 * Sanitiza los valores guardados desde el formulario de ajustes.
 *
 * @param array<string,mixed> $input Valores recibidos.
 * @return array<string,string>
 */
function ruralidad_solicitud_sanitize_options( $input ) {
	$defaults = ruralidad_solicitud_get_options();
	$clean    = array();

	$raw_url = isset( $input['api_base_url'] ) ? trim( (string) $input['api_base_url'] ) : $defaults['api_base_url'];
	$clean['api_base_url'] = untrailingslashit( esc_url_raw( $raw_url ) );

	$raw_slug = isset( $input['form_slug'] ) ? trim( (string) $input['form_slug'] ) : $defaults['form_slug'];
	$clean['form_slug'] = sanitize_title( $raw_slug );

	$raw_dpt = isset( $input['dpt_short_code'] ) ? trim( (string) $input['dpt_short_code'] ) : $defaults['dpt_short_code'];
	$clean['dpt_short_code'] = sanitize_text_field( $raw_dpt );

	$raw_root = isset( $input['dpt_root_id'] ) ? trim( (string) $input['dpt_root_id'] ) : '';
	$clean['dpt_root_id'] = sanitize_text_field( $raw_root );

	return $clean;
}

/**
 * Registra la página bajo el menú Ajustes de WordPress.
 */
function ruralidad_solicitud_add_admin_menu() {
	add_options_page(
		'Solicitud de Ruralidad',
		'Solicitud de Ruralidad',
		'manage_options',
		'ruralidad-solicitud-settings',
		'ruralidad_solicitud_render_settings_page'
	);
}
add_action( 'admin_menu', 'ruralidad_solicitud_add_admin_menu' );

/**
 * Registra secciones y campos con Settings API.
 */
function ruralidad_solicitud_register_settings() {
	register_setting(
		'ruralidad_solicitud_group',
		RURALIDAD_SOLICITUD_OPTION_KEY,
		array(
			'type'              => 'array',
			'sanitize_callback' => 'ruralidad_solicitud_sanitize_options',
		)
	);

	add_settings_section(
		'ruralidad_solicitud_connection',
		'Conexión con monolith-backend',
		function () {
			echo '<p>Configure los parámetros de conexión hacia el backend de formularios y la tabla geográfica DPT. Inserte el formulario en cualquier página usando el shortcode <code>[ruralidad_solicitud]</code>.</p>';
		},
		'ruralidad-solicitud-settings'
	);

	$fields = array(
		'api_base_url'   => array(
			'label'       => 'URL Base del Backend',
			'placeholder' => 'http://divulgacion.ine.gob.ve/api/v1',
			'description' => 'URL base del backend usada por WordPress para comunicarse con el servicio (conserve el prefijo /api/v1 si el proxy inverso lo monta ahí).',
		),
		'form_slug'      => array(
			'label'       => 'Slug del Formulario',
			'placeholder' => 'solicitud-ruralidad',
			'description' => 'Identificador público del formulario registrado en monolith-backend.',
		),
		'dpt_short_code' => array(
			'label'       => 'ShortCode Tabla DPT',
			'placeholder' => 'LbSczxHwXc',
			'description' => 'Código corto público (/t/:shortCode) de la tabla de Estados, Municipios y Parroquias.',
		),
		'dpt_root_id'    => array(
			'label'       => 'ID Raíz DPT (opcional)',
			'placeholder' => 'entity-c65f62ac-40ec-48fc-a6af-ec667b2bd48d',
			'description' => 'Identificador del nodo raíz en la tabla DPT. Déjelo vacío para consultar father=null.',
		),
	);

	foreach ( $fields as $key => $meta ) {
		add_settings_field(
			'ruralidad_field_' . $key,
			esc_html( $meta['label'] ),
			function () use ( $key, $meta ) {
				$options = ruralidad_solicitud_get_options();
				$value   = isset( $options[ $key ] ) ? $options[ $key ] : '';
				printf(
					'<input type="text" id="ruralidad_%1$s" name="%2$s[%1$s]" value="%3$s" placeholder="%4$s" class="regular-text" /><p class="description">%5$s</p>',
					esc_attr( $key ),
					esc_attr( RURALIDAD_SOLICITUD_OPTION_KEY ),
					esc_attr( $value ),
					esc_attr( $meta['placeholder'] ),
					esc_html( $meta['description'] )
				);
			},
			'ruralidad-solicitud-settings',
			'ruralidad_solicitud_connection'
		);
	}
}
add_action( 'admin_init', 'ruralidad_solicitud_register_settings' );

/**
 * Renderiza la pantalla de ajustes en WP Admin.
 */
function ruralidad_solicitud_render_settings_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	?>
	<div class="wrap">
		<h1>Solicitud de Constancia de Ruralidad</h1>
		<form method="post" action="options.php">
			<?php
			settings_fields( 'ruralidad_solicitud_group' );
			do_settings_sections( 'ruralidad-solicitud-settings' );
			submit_button( 'Guardar configuración' );
			?>
		</form>
		<hr />
		<h2>Uso del Shortcode</h2>
		<p>Coloque <code>[ruralidad_solicitud]</code> en cualquier página o entrada de WordPress.</p>
		<p>Opcionalmente puede sobrescribir parámetros en una página específica: <code>[ruralidad_solicitud slug="solicitud-ruralidad"]</code>.</p>
	</div>
	<?php
}
