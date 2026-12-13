<?php
use PHPUnit\Framework\TestCase;
require_once '/var/www/html/wp-load.php';

final class FokusTest extends TestCase {
    public function testWordPressRoundTrips(): void {
        ob_start();
        try {
            require __DIR__.'/check.php';
            $log=ob_get_contents();
        } finally {
            ob_end_clean();
        }
        foreach (['attachment alt-text','menu-item link-name','post heading-level','post link-name','Checkout protected'] as $label) {
            self::assertStringContainsString($label,$log);
        }
    }

    public function testStaleContentCannotBeReplaced(): void {
        $this->expectException(RuntimeException::class);
        Fokus\replace_content('heading-level','<h4>Changed</h4>','<h4>Old</h4>','<h3>Old</h3>');
    }

    public function testHeadingBlockLevelFollowsHtml(): void {
        $before='<h4 class="wp-block-heading">Opis</h4>';
        $after='<h2 class="wp-block-heading">Opis</h2>';
        $content="<!-- wp:heading {\"level\":4} -->\n".$before."\n<!-- /wp:heading -->";
        self::assertSame("<!-- wp:heading {\"level\":2} -->\n".$after."\n<!-- /wp:heading -->",Fokus\replace_content('heading-level',$content,$before,$after));
        $default=Fokus\replace_content('heading-level','<!-- wp:heading --><h2>A</h2><!-- /wp:heading -->','<h2>A</h2>','<h3>A</h3>');
        self::assertSame('<!-- wp:heading {"level":3} --><h3>A</h3><!-- /wp:heading -->',$default);
    }

    public function testRejectsInjectedMarkup(): void {
        $this->expectException(RuntimeException::class);
        Fokus\replace_content('link-name','<a></a>','<a></a>','<a><script>alert()</script></a>');
    }

    public function testRejectsUnknownVersion(): void {
        $this->expectException(RuntimeException::class);
        Fokus\parse_report('{"schemaVersion":"9.9","fixes":[],"findings":[]}');
    }
}
