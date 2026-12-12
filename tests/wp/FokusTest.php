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

    public function testRejectsInjectedMarkup(): void {
        $this->expectException(RuntimeException::class);
        Fokus\replace_content('link-name','<a></a>','<a></a>','<a><script>alert()</script></a>');
    }

    public function testRejectsUnknownVersion(): void {
        $this->expectException(RuntimeException::class);
        Fokus\parse_report('{"schemaVersion":"9.9","fixes":[],"findings":[]}');
    }
}
