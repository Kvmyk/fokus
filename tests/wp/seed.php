<?php
WC_Install::create_pages();
update_option('woocommerce_coming_soon','no');
foreach (['cart','checkout'] as $name) {
    wp_update_post(['ID'=>wc_get_page_id($name),'post_content'=>'[woocommerce_'.$name.']']);
}
if (!wc_get_product_id_by_sku('fokus-1')) {
    $category = wp_insert_term('Fokus','product_cat');
    foreach (['Fokus 1','Fokus 2'] as $i => $name) {
        $p = new WC_Product_Simple();
        $p->set_name($name);
        $p->set_sku('fokus-' . ($i+1));
        $p->set_regular_price('10');
        $p->set_category_ids([$category['term_id']]);
        $p->set_description('<h5>Opis</h5>');
        $p->save();
    }
    $id=wp_insert_post(['post_type'=>'page','post_status'=>'publish','post_title'=>'Sklep','post_content'=>'[product_categories hide_empty="1"]']);
    update_option('page_on_front',$id);
    update_option('show_on_front','page');
}
$p=wc_get_product(wc_get_product_id_by_sku('fokus-1'));
if ($p && $p->get_description()==='<h3>Opis</h3>') {
    $p->set_description('<h5>Opis</h5>');
    $p->save();
}
