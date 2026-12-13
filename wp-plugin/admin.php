<?php
namespace Fokus;
defined('ABSPATH') || exit;

function capability() {
    return current_user_can('manage_options') ? 'manage_options' : 'manage_woocommerce';
}
add_action('admin_menu',static function(){
    add_menu_page('Fokus','Fokus',capability(),'fokus',__NAMESPACE__.'\\panel','dashicons-visibility');
});
function form_start($action,$upload=false) {
    echo '<form method="post" action="'.esc_url(admin_url('admin.php?page=fokus')).'"'.($upload?' enctype="multipart/form-data"':'').'>';
    wp_nonce_field('fokus_'.$action,'_fokus_'.$action,false);
    echo '<input type="hidden" name="fokus_action" value="'.esc_attr($action).'">';
}
function button($pl,$en,$name='submit',$value='1',$described='') {
    echo '<button class="button button-primary" name="'.esc_attr($name).'" value="'.esc_attr($value).'"'.($described?' aria-describedby="'.esc_attr($described).'"':'').'>'.esc_html(tr($pl,$en)).'</button>';
}
function process_request() {
    $action=sanitize_key($_POST['fokus_action']??'');
    check_admin_referer('fokus_'.$action,'_fokus_'.$action);
    if ($action==='token') return token();
    if ($action==='import') {
        $file=$_FILES['report']??[];
        check(isset($file['tmp_name']) && is_uploaded_file($file['tmp_name']) && !$file['error'] && $file['size']<=10*1024*1024);
        $report=parse_report(file_get_contents($file['tmp_name']));
        update_option('fokus_report',$report,false);
    } elseif ($action==='undo') {
        undo(absint($_POST['undo']));
    } elseif ($action==='approve') {
        $report=get_option('fokus_report',[]);
        check(hash_equals(hash('sha256',serialize($report)),(string)($_POST['digest']??'')));
        $by_id=array_column($report['findings'],null,'id');
        $selected=isset($_POST['one'])?[$_POST['one']]:($_POST['selected']??[]);
        check(is_array($selected) && count($selected)>0);
        foreach ($selected as $index) {
            $i=absint($index);
            check(isset($report['fixes'][$i],$_POST['after'][$i]));
            $fix=$report['fixes'][$i];
            approve($fix,$by_id[$fix['findingId']]['url'],wp_unslash($_POST['after'][$i]));
        }
    } else check(false);
    return tr('Zapisano.','Saved.');
}
function panel() {
    if (!current_user_can(capability())) wp_die(esc_html(tr('Brak dostępu','Access denied')));
    echo '<div id="fokus-panel" class="wrap"><h1>Fokus</h1>';
    if (isset($_POST['fokus_action'])) {
        try {
            $message=process_request();
            echo '<div class="notice notice-success"><p role="status">'.esc_html($message).'</p>';
            if (sanitize_key($_POST['fokus_action'])==='token') {
                echo '<p>'.esc_html(tr('Token jest ważny 10 minut i działa raz. Ustaw go w zmiennej środowiskowej FOKUS_TOKEN przed uruchomieniem skanu.','The token is valid for 10 minutes and works once. Set it in the FOKUS_TOKEN environment variable before you start the scan.')).'</p>';
            }
            echo '</div>';
        } catch (\Throwable $e) {
            echo '<div class="notice notice-error"><p role="alert">'.esc_html(tr('Nie ukończono operacji. Sprawdź dziennik. ','Operation incomplete. Check the log. ').$e->getMessage()).'</p></div>';
        }
    }
    echo '<h2>'.esc_html(tr('Skan i import','Scan and import')).'</h2>';
    form_start('token');
    button('Wygeneruj jednorazowy token (10 min)','Create a single-use token (10 min)');
    echo '</form>';
    form_start('import',true);
    echo '<p><label>report.json <input name="report" type="file" accept=".json" required></label></p>';
    button('Importuj raport','Import report');
    echo '</form>';
    $r=get_option('fokus_report',[]);
    if ($r) {
        echo '<h2>'.esc_html(tr('Wyniki automatyczne wymagające weryfikacji','Automated findings for review')).'</h2>';
        echo '<form method="get"><input type="hidden" name="page" value="fokus">';
        $filters=[];
        foreach (['url'=>tr('Strona','Page'),'wcag'=>'WCAG','certainty'=>tr('Pewność','Certainty'),'fixability'=>tr('Możliwość naprawy','Fixability')] as $key=>$label) {
            $options=[];
            foreach ($r['findings'] as $f) foreach ((array)$f[$key] as $v) $options[$v]=true;
            $filters[$key]=sanitize_text_field(wp_unslash($_GET['filter_'.$key]??''));
            echo '<p><label>'.esc_html($label).' <select name="filter_'.esc_attr($key).'"><option value="">'.esc_html(tr('Wszystkie','All')).'</option>';
            foreach (array_keys($options) as $v) echo '<option '.selected($v,$filters[$key],false).'>'.esc_html($v).'</option>';
            echo '</select></label></p>';
        }
        button('Filtruj','Filter');
        echo '</form>';
        foreach ($r['findings'] as $f) {
            foreach ($filters as $key=>$v) if ($v!=='' && !in_array($v,(array)$f[$key],true)) continue 2;
            echo '<h3>'.esc_html($f['message'][tr('pl','en')]).'</h3><p>'.esc_html($f['url'].' · '.$f['selector'].' · '.$f['certainty'].' · WCAG '.implode(', ',$f['wcag']).' · '.$f['fixability']).'</p>';
            echo '<details><summary>'.esc_html(tr('Dowody','Evidence')).'</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'.esc_html(wp_json_encode($f['evidence']??[],JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE)).'</pre></details>';
        }
        echo '<h2>'.esc_html(tr('Propozycje zmian','Proposed changes')).'</h2>';
        if ($r['fixes']) {
            form_start('approve');
            echo '<input type="hidden" name="digest" value="'.esc_attr(hash('sha256',serialize($r))).'">';
            $kinds=[
                'alt-text'=>tr('Tekst alternatywny obrazu','Image alternative text'),
                'link-name'=>tr('Nazwa linku','Link name'),
                'button-name'=>tr('Nazwa przycisku','Button name'),
                'heading-level'=>tr('Poziom nagłówka','Heading level'),
                'form-label'=>tr('Etykieta pola','Field label'),
            ];
            foreach ($r['fixes'] as $i=>$fix) {
                $legend='fokus-fix-'.(int)$i;
                echo '<fieldset><legend id="'.esc_attr($legend).'">'.esc_html(($kinds[$fix['kind']]??$fix['kind']).' ('.$fix['target']['ref'].')').'</legend><p>'.esc_html($fix['rationale']).'</p>';
                echo '<label><input type="checkbox" name="selected[]" value="'.(int)$i.'" aria-describedby="'.esc_attr($legend).'">'.esc_html(tr('Zaznacz do zatwierdzenia','Select for approval')).'</label>';
                echo '<p>'.esc_html(tr('Przed','Before')).' <code>'.esc_html($fix['before']).'</code></p>';
                echo '<p><label>'.esc_html(tr('Po','After')).' <textarea class="large-text" name="after['.(int)$i.']">'.esc_textarea($fix['after']).'</textarea></label></p>';
                button('Zatwierdź zmianę','Approve change','one',(string)$i,$legend);
                echo '</fieldset><hr>';
            }
            button('Zatwierdź zaznaczone','Approve selected');
            echo '</form>';
        }
    }
    echo '<h2>'.esc_html(tr('Dziennik zmian','Change log')).'</h2>';
    form_start('undo');
    foreach (array_reverse(get_option('fokus_log',[]),true) as $i=>$entry) {
        echo '<p>'.esc_html($entry['time'].' · '.$entry['fix']['target']['ref'].' · #'.$entry['user']).' ';
        if (empty($entry['undone'])) button('Cofnij #'.$i,'Undo #'.$i,'undo',(string)$i);
        else echo esc_html(tr('Cofnięto','Undone'));
        echo '</p>';
    }
    echo '</form></div>';
}
add_action('admin_notices',static function(){
    $screen=get_current_screen();
    if (!$screen || $screen->post_type!=='product' || $screen->base!=='post') return;
    $img=get_post_thumbnail_id(get_the_ID());
    if ($img && !get_post_meta($img,'_wp_attachment_image_alt',true)) {
        echo '<div class="notice notice-warning"><p>'.esc_html(tr('Fokus – sprawdź pusty tekst alternatywny zdjęcia produktu.','Fokus – review the empty alternative text of the product image.')).'</p></div>';
    }
});
