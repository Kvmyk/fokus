#!/bin/sh
set -eu
php -r "copy('https://phar.phpunit.de/phpunit-10.5.67.phar','/tmp/fokus-phpunit.phar') || exit(1);"
echo "0635a0a340df88ea3a2c4e726a0df14160fbb542550a36cbda70921dbd756f95  /tmp/fokus-phpunit.phar" | sha256sum -c -
HTTP_HOST=127.0.0.1:18764 php /tmp/fokus-phpunit.phar --do-not-cache-result /tests/FokusTest.php
