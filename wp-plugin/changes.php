<?php
namespace Fokus;
defined('ABSPATH') || exit;

function tr($pl,$en) {
    return str_starts_with(get_user_locale(),'pl') ? $pl : $en;
}
function check($ok) {
    if (!$ok) throw new \RuntimeException(tr('Nieprawidłowe dane, brak uprawnień lub konflikt. Sprawdź bieżącą treść.', 'Invalid data, permissions or conflict. Check the current content.'));
}
function parse_report($json) {
    $report = json_decode($json,true,64,JSON_THROW_ON_ERROR);
    check(($report['schemaVersion']??null)==='1.0' && isset($report['findings'],$report['fixes']) && is_array($report['findings']) && is_array($report['fixes']) && array_is_list($report['findings']) && array_is_list($report['fixes']));
    $indexed=[];
    foreach ($report['findings'] as $f) {
        foreach (['id','ruleId','url','selector','certainty','fixability'] as $k) check(is_string($f[$k]??null));
        check(isset($f['message']['pl'],$f['message']['en']) && is_string($f['message']['pl']) && is_string($f['message']['en']));
        check(is_array($f['wcag']??null) && count(array_filter($f['wcag'],'is_string'))===count($f['wcag']));
        check(in_array($f['certainty'],['confirmed','likely','needs-review'],true) && !(($f['layer']??'')==='judge' && $f['certainty']==='confirmed'));
        check(!isset($indexed[$f['id']]));
        $indexed[$f['id']]=$f;
    }
    foreach ($report['fixes'] as $fix) {
        foreach (['findingId','kind','before','after','rationale'] as $k) check(is_string($fix[$k]??null));
        $f=$indexed[$fix['findingId']]??null;
        check($f && ($fix['target']['platform']??null)==='wordpress' && is_string($fix['target']['field']??null));
        check(is_string($f['sourceRef']??null) && $f['sourceRef']===($fix['target']['ref']??null));
    }
    return $report;
}
function target($fix,$url) {
    $ref=$fix['target']['ref'];
    check(preg_match('/^wp:(attachment|post|menu-item):([1-9][0-9]*)(?::(content|excerpt))?$/D',$ref,$m));
    $id=(int)$m[2];
    $type=get_post_type($id);
    check($type && !protected_id($id) && !protected_id(url_to_postid($url)));
    $origin=wp_parse_url(home_url());
    $u=wp_parse_url($url);
    foreach (['host','port','scheme'] as $key) check(($origin[$key]??null)===($u[$key]??null));
    $path=rawurldecode($u['path']??'/');
    check(!preg_match('~/(cart|checkout|my-account|koszyk|kasa|moje-konto|order-pay)(/|$)~i',$path));
    foreach (['cart','checkout','myaccount'] as $page) {
        $page_id=(int)get_option('woocommerce_'.$page.'_page_id');
        if ($page_id>0) {
            $slug=wp_parse_url(get_permalink($page_id),PHP_URL_PATH);
            if ($slug && $slug!=='/') check(!str_starts_with(trailingslashit($path),trailingslashit($slug)));
        }
    }
    $field=$fix['target']['field'];
    $kind=$fix['kind'];
    if ($m[1]==='attachment') {
        check($type==='attachment' && $kind==='alt-text' && $field==='_wp_attachment_image_alt' && !isset($m[3]));
    } elseif ($m[1]==='menu-item') {
        check($type==='nav_menu_item' && $kind==='link-name' && $field==='post_title' && !isset($m[3]) && current_user_can('edit_theme_options'));
    } else {
        check(in_array($type,['post','page','product'],true) && in_array($kind,['heading-level','link-name'],true));
        check(isset($m[3]) && $field===($m[3]==='excerpt'?'post_excerpt':'post_content'));
    }
    check(current_user_can('edit_post',$id));
    return [$id,$field];
}
function value($id,$field) {
    return $field==='_wp_attachment_image_alt' ? (string)get_post_meta($id,$field,true) : (string)get_post_field($field,$id,'raw');
}
/**
 * Keeps the block editor's heading level in step with the changed HTML.
 * Without it the editor reports the heading block as invalid.
 */
function heading_block($head,$level) {
    if (!preg_match('~<!--\s+wp:heading(\s+(\{.*?\}))?\s+-->(\s*)$~sD',$head,$b,PREG_OFFSET_CAPTURE)) return $head;
    $json=$b[2][1]>=0 ? $b[2][0] : '';
    if (preg_match('~"level":[1-6]~',$json)) {
        $json=preg_replace('~"level":[1-6]~','"level":'.$level,$json,1);
    } elseif ($level!==2) {
        $json=$json==='' || $json==='{}' ? '{"level":'.$level.'}' : '{"level":'.$level.','.substr($json,1);
    }
    return substr($head,0,$b[0][1]).'<!-- wp:heading '.($json!==''?$json.' ':'').'-->'.$b[3][0];
}
function replace_content($kind,$current,$before,$after) {
    check($before!=='' && substr_count($current,$before)===1);
    if ($kind==='heading-level') {
        check(preg_match('~^<h([1-6])([^>]*)>(.*?)</h\\1>$~sD',$before,$m));
        check(preg_match('~^<h([1-6])~',$after,$n));
        check($after==='<h'.$n[1].$m[2].'>'.$m[3].'</h'.$n[1].'>');
        $at=strpos($current,$before);
        return heading_block(substr($current,0,$at),(int)$n[1]).$after.substr($current,$at+strlen($before));
    } else {
        check(preg_match('~^(<a(?: [^>]*)?>)\\s*</a>$~sD',$before,$m));
        check(str_starts_with($after,$m[1]) && str_ends_with($after,'</a>'));
        $text=substr($after,strlen($m[1]),-4);
        check(trim($text)!=='' && !preg_match('/[<>\\[\\]]/',$text));
    }
    return str_replace($before,$after,$current);
}
function store_value($id,$field,$new) {
    if ($field==='_wp_attachment_image_alt') {
        check(update_post_meta($id,$field,wp_slash($new))!==false);
    } else {
        if (in_array($field,['post_content','post_excerpt'],true)) {
            if (!post_type_supports(get_post_type($id),'revisions')) add_post_type_support(get_post_type($id),'revisions');
            check(wp_revisions_enabled(get_post($id)));
            wp_save_post_revision($id);
        }
        $saved=wp_update_post(wp_slash(['ID'=>$id,$field=>$new]),true);
        check(!is_wp_error($saved) && $saved);
    }
}
function approve($fix,$url,$after) {
    [$id,$field]=target($fix,$url);
    $old=value($id,$field);
    if (in_array($field,['post_content','post_excerpt'],true)) {
        $new=replace_content($fix['kind'],$old,$fix['before'],$after);
    } else {
        check($old===$fix['before']);
        $new=sanitize_text_field($after);
        check($new===$after && ($new!=='' || $fix['kind']==='alt-text'));
    }
    check($old!==$new);
    store_value($id,$field,$new);
    $log=get_option('fokus_log',[]);
    $log[]=['fix'=>$fix,'url'=>$url,'before'=>$old,'after'=>value($id,$field),'user'=>get_current_user_id(),'time'=>current_time('mysql')];
    check(update_option('fokus_log',$log,false));
}
function undo($i) {
    $log=get_option('fokus_log',[]);
    check(isset($log[$i]) && empty($log[$i]['undone']));
    $entry=$log[$i];
    [$id,$field]=target($entry['fix'],$entry['url']);
    check(value($id,$field)===$entry['after']);
    store_value($id,$field,$entry['before']);
    $log[$i]['undone']=true;
    check(update_option('fokus_log',$log,false));
}
