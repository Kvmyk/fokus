<?php
// Execute only in the disposable test installation.
wp_set_current_user(1);
if (home_url()!=='http://127.0.0.1:18764') throw new Exception('Unexpected host');
$img=wp_insert_attachment(['post_title'=>'Test','post_mime_type'=>'image/png']);
$post=wp_insert_post(['post_type'=>'post','post_content'=>'<h4>Test</h4><a href="/"> </a>','post_status'=>'publish','post_title'=>'Test']);
$menu=wp_insert_post(['post_type'=>'nav_menu_item','post_title'=>'Menu','post_status'=>'publish']);
$cases=[
    [$img,'attachment','alt-text','_wp_attachment_image_alt','','Text'],
    [$menu,'menu-item','link-name','post_title','Menu','Menu 2'],
    [$post,'post','heading-level','post_content','<h4>Test</h4>','<h2>Test</h2>'],
    [$post,'post','link-name','post_content','<a href="/"> </a>','<a href="/">Home</a>']
];
foreach ($cases as [$id,$type,$kind,$field,$before,$after]) {
    $target=['ref'=>"wp:$type:$id".($type==='post'?':content':''),'field'=>$field,'platform'=>'wordpress'];
    $fix=compact('kind','target','before','after');
    $old=Fokus\value($id,$field);
    Fokus\approve($fix,home_url('/'),$after);
    if (!str_contains(Fokus\value($id,$field),$after)) throw new Exception($kind);
    Fokus\undo(array_key_last(get_option('fokus_log')));
    if (Fokus\value($id,$field)!==$old) throw new Exception('Undo '.$kind);
    echo "$type $kind OK\n";
}
try {
    Fokus\approve($fix,home_url('/checkout/'),$after);
    throw new Exception('Protected page');
} catch (RuntimeException $expected) {echo "Checkout protected\n";}
wp_delete_post($post,true);
wp_delete_post($menu,true);
wp_delete_attachment($img,true);
