<?php
/**
 * Plugin Name: Fokus
 * Description: Import raportów dostępności i zatwierdzanie poprawek treści.
 * Version: 0.1.0
 * Requires PHP: 8.1
 * Requires at least: 6.4
 * WC requires at least: 8.0
 * License: GPL-2.0-or-later
 * Text Domain: fokus
 */
namespace Fokus;
defined('ABSPATH') || exit;
require_once __DIR__.'/changes.php';
require_once __DIR__.'/admin.php';

function protected_id($id) {
    foreach (['cart','checkout','myaccount'] as $name) {
        if ($id && (int)get_option('woocommerce_'.$name.'_page_id') === (int)$id) return true;
    }
    return false;
}
function token() {
    $secret = bin2hex(random_bytes(32));
    set_transient('fokus_once_'.hash('sha256',$secret), 1, 600);
    return $secret;
}
function scan_mode() {
    $secret = $_SERVER['HTTP_X_FOKUS_TOKEN'] ?? '';
    $session = $_SERVER['HTTP_X_FOKUS_SESSION'] ?? '';
    if ($secret) {
        $key = 'fokus_once_'.hash('sha256',$secret);
        if (!get_transient($key) || !delete_transient($key)) return;
        $session = bin2hex(random_bytes(32));
        set_transient('fokus_scan_'.hash('sha256',$session), 1, 900);
        header('X-Fokus-Session: '.$session);
    } elseif (!$session || !get_transient('fokus_scan_'.hash('sha256',$session))) return;
    if (!defined('DONOTCACHEPAGE')) define('DONOTCACHEPAGE',true);
    nocache_headers();
    header('Cache-Control: private, no-store');
    if (protected_id(get_queried_object_id()) || (function_exists('is_cart') && (is_cart() || is_checkout() || is_account_page()))) {
        add_action('wp_head', static function(){echo '<meta data-fokus-readonly="1" name="fokus" content="readonly">';});
        return;
    }
    add_filter('wp_get_attachment_image_attributes',static function($attrs,$img){
        $attrs['data-fokus-src']='wp:attachment:'.(int)$img->ID;
        return $attrs;
    },10,2);
    add_filter('nav_menu_link_attributes',static function($attrs,$item){
        $attrs['data-fokus-src']='wp:menu-item:'.(int)$item->ID;
        return $attrs;
    },10,2);
    foreach (['the_content'=>'content','woocommerce_short_description'=>'excerpt'] as $hook=>$field) {
        add_filter($hook,static function($text) use ($field){
            $id=get_the_ID();
            if (!$id || !$text || protected_id($id)) return $text;
            return '<div data-fokus-src="wp:post:'.(int)$id.':'.$field.'">'.$text.'</div>';
        },99);
    }
}
add_action('template_redirect',__NAMESPACE__.'\\scan_mode',1);
