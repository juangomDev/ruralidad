<?php
/**
 * Plugin Name: Solicitud de Constancia de Ruralidad (INE)
 * Plugin URI:  http://divulgacion.ine.gob.ve
 * Description: Formulario público de 2 pasos para registrar solicitudes de constancia de ruralidad conectado a monolith-backend mediante shortcode [ruralidad_solicitud].
 * Version:     1.0.0
 * Author:      INE — Servicios de Atención al Usuario
 * Text Domain: ruralidad-solicitud
 * Requires at least: 6.0
 * Requires PHP: 7.4
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'RURALIDAD_SOLICITUD_VERSION', '1.0.0' );
define( 'RURALIDAD_SOLICITUD_DIR', plugin_dir_path( __FILE__ ) );
define( 'RURALIDAD_SOLICITUD_URL', plugin_dir_url( __FILE__ ) );

require_once RURALIDAD_SOLICITUD_DIR . 'includes/settings.php';
require_once RURALIDAD_SOLICITUD_DIR . 'includes/api-proxy.php';

/**
 * Registra el script compilado del formulario sin encolarlo globalmente.
 * Solo se encola cuando el shortcode [ruralidad_solicitud] se renderiza.
 */
function ruralidad_solicitud_register_assets() {
	$script_path = RURALIDAD_SOLICITUD_DIR . 'assets/ruralidad-solicitud.js';
	$version     = file_exists( $script_path )
		? (string) filemtime( $script_path )
		: RURALIDAD_SOLICITUD_VERSION;

	wp_register_script(
		'ruralidad-solicitud-app',
		RURALIDAD_SOLICITUD_URL . 'assets/ruralidad-solicitud.js',
		array(),
		$version,
		true
	);
}
add_action( 'wp_enqueue_scripts', 'ruralidad_solicitud_register_assets' );

/**
 * Shortcode [ruralidad_solicitud] con atributos opcionales:
 * api, slug, dpt, dpt_root.
 *
 * @param array<string,string> $atts Atributos pasados al shortcode.
 * @return string HTML del punto de montaje con configuración sanitizada.
 */
function ruralidad_solicitud_render_shortcode( $atts = array() ) {
	$saved = ruralidad_solicitud_get_options();

	$merged = shortcode_atts(
		array(
			'api'      => $saved['api_base_url'],
			'slug'     => $saved['form_slug'],
			'dpt'      => $saved['dpt_short_code'],
			'dpt_root' => $saved['dpt_root_id'],
		),
		$atts,
		'ruralidad_solicitud'
	);

	wp_enqueue_script( 'ruralidad-solicitud-app' );

	$configured_api = untrailingslashit( esc_url_raw( $saved['api_base_url'] ) );
	$requested_api  = untrailingslashit( esc_url_raw( $merged['api'] ) );
	$api_base_url   = $requested_api === $configured_api
		? untrailingslashit( rest_url( 'ruralidad-solicitud/v1' ) )
		: $requested_api;

	$config = array(
		'apiBaseUrl'   => $api_base_url,
		'formSlug'     => sanitize_title( $merged['slug'] ),
		'dptShortCode' => sanitize_text_field( $merged['dpt'] ),
		'dptRootId'    => sanitize_text_field( $merged['dpt_root'] ),
	);

	$config_json = wp_json_encode( $config );

	return sprintf(
		'<div class="ruralidad-solicitud-mount" data-config="%s" aria-live="polite"></div>',
		esc_attr( $config_json ? $config_json : '{}' )
	);
}
add_shortcode( 'ruralidad_solicitud', 'ruralidad_solicitud_render_shortcode' );
