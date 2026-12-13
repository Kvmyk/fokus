#!/bin/sh
set -eu
# WP-CLI's default auto context runs plugin and theme commands as an admin request, so the first
# one after activating WooCommerce hits its setup-wizard redirect and exits 0
# without doing anything. The cli context skips admin_init.
wp() { command wp --context=cli "$@"; }
until test -f wp-config.php; do sleep 2; done
wp core is-installed || wp core install --url=http://127.0.0.1:18764 --title=Fokus --admin_user=fokus --admin_password=local-test-only --admin_email=test@example.invalid --skip-email
wp option update home http://127.0.0.1:18764
wp option update siteurl http://127.0.0.1:18764
wp rewrite structure '/%postname%/' --hard
wp plugin is-active woocommerce || wp plugin install woocommerce --activate
wp theme is-installed storefront || wp theme install storefront
wp theme activate storefront
wp plugin activate fokus
wp eval-file /tests/seed.php
