<?php
/**
 * Proxy same-origin hacia los endpoints públicos de monolith-backend.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Ejecuta una petición JSON al backend configurado y conserva su status HTTP.
 *
 * @param string $url URL del endpoint remoto.
 * @param array  $args Argumentos para wp_remote_request().
 * @return WP_REST_Response|WP_Error
 */
function ruralidad_solicitud_proxy_request( $url, $args ) {
	$response = wp_remote_request( $url, $args );
	if ( is_wp_error( $response ) ) {
		return new WP_Error(
			'ruralidad_backend_unavailable',
			'No fue posible conectar con el servidor de solicitudes.',
			array( 'status' => 502 )
		);
	}

	$body   = wp_remote_retrieve_body( $response );
	$parsed = json_decode( $body );
	if ( JSON_ERROR_NONE !== json_last_error() ) {
		return new WP_Error(
			'ruralidad_backend_invalid_response',
			'El servidor de solicitudes devolvió una respuesta inválida.',
			array( 'status' => 502 )
		);
	}

	return new WP_REST_Response( $parsed, wp_remote_retrieve_response_code( $response ) );
}

/**
 * Reenvía la consulta pública del catálogo DPT.
 *
 * @param WP_REST_Request $request Solicitud REST.
 * @return WP_REST_Response|WP_Error
 */
function ruralidad_solicitud_proxy_dpt( $request ) {
	$options    = ruralidad_solicitud_get_options();
	$short_code = rawurlencode( sanitize_text_field( $request['short_code'] ) );
	$father     = sanitize_text_field( (string) $request->get_param( 'father' ) );
	$limit      = absint( $request->get_param( 'limit' ) );
	$url        = untrailingslashit( $options['api_base_url'] ) . '/t/' . $short_code;
	$url        = add_query_arg(
		array(
			'father' => '' !== $father ? $father : 'null',
			'format' => 'rows',
			'limit'  => $limit > 0 ? min( $limit, 250 ) : 250,
		),
		$url
	);

	return ruralidad_solicitud_proxy_request(
		$url,
		array(
			'method'  => 'GET',
			'timeout' => 20,
			'headers' => array( 'Accept' => 'application/json' ),
		)
	);
}

/**
 * Reenvía el envío público del formulario.
 *
 * @param WP_REST_Request $request Solicitud REST.
 * @return WP_REST_Response|WP_Error
 */
function ruralidad_solicitud_proxy_entry( $request ) {
	$options = ruralidad_solicitud_get_options();
	$slug    = rawurlencode( sanitize_title( $request['form_slug'] ) );
	$url     = untrailingslashit( $options['api_base_url'] ) . '/public/forms/' . $slug . '/entries';

	return ruralidad_solicitud_proxy_request(
		$url,
		array(
			'method'  => 'POST',
			'timeout' => 25,
			'headers' => array(
				'Accept'       => 'application/json',
				'Content-Type' => 'application/json',
			),
			'body'    => $request->get_body(),
		)
	);
}

/**
 * Registra únicamente las rutas públicas utilizadas por el formulario.
 */
function ruralidad_solicitud_register_api_proxy_routes() {
	register_rest_route(
		'ruralidad-solicitud/v1',
		'/t/(?P<short_code>[A-Za-z0-9_-]+)',
		array(
			'methods'             => WP_REST_Server::READABLE,
			'callback'            => 'ruralidad_solicitud_proxy_dpt',
			'permission_callback' => '__return_true',
			'args'                => array(
				'father' => array( 'sanitize_callback' => 'sanitize_text_field' ),
				'limit'  => array( 'sanitize_callback' => 'absint' ),
			),
		)
	);

	register_rest_route(
		'ruralidad-solicitud/v1',
		'/public/forms/(?P<form_slug>[A-Za-z0-9_-]+)/entries',
		array(
			'methods'             => WP_REST_Server::CREATABLE,
			'callback'            => 'ruralidad_solicitud_proxy_entry',
			'permission_callback' => '__return_true',
		)
	);
}
add_action( 'rest_api_init', 'ruralidad_solicitud_register_api_proxy_routes' );
