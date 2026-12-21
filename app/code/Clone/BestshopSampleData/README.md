# Clone_BestshopSampleData

Demo catalog for previewing the `Clone/bestshop` storefront theme. It mirrors the
content of the SM BestShop demo (https://demo.magentech.com/magento/sm_bestshop/pub/).

```bash
php bin/magento bestshop:sampledata:install            # run as the web server user (www-data)
php bin/magento bestshop:sampledata:install --no-reindex
```

Jenkins can run it after a deploy: build the `kyosm` job with `INSTALL_SAMPLE_DATA` checked.

## What it creates

| Data | Details |
| --- | --- |
| Categories | 67: the demo's "All Categories" tree (13 top-level, up to 3 levels, so "More Categories" appears) and the "Collection" mega-menu groups, plus 4 hidden collections that feed the home page: `hot-deals`, `new-arrivals`, `top-rated`, `most-selling` |
| Products | 48 simple products (SKU prefix `BS-`), images from `fixtures/images`, qty 100 |
| Prices | sale prices on 20 products. The 10 "Hot Deals" also get a sale window that ends 2–20 days after the run, which drives the countdown |
| Reviews | 96 approved reviews with star votes. The "Quality" rating is enabled for the default store view |
| CMS | `home` page: each product widget reads its own category, and categories, banners and the slider link to real pages. `bestshop-main-menu` block: Collection links point to the categories. Creates the `about-us` page if it is missing |

Then it reindexes everything (unless `--no-reindex`) and cleans the cache.

## Running it again

Categories, products and reviews that already exist are kept. A new run:

* moves the deal end dates forward again, so the countdowns keep running,
* rewrites the `home` page and the `bestshop-main-menu` block from `fixtures/`. **Edits made to these in the admin are lost.**

Edit `fixtures/catalog.json` to change the data.

## Removing the demo data

Delete the products with SKUs starting with `BS-` and the categories under the root
that the installer created (Catalog → Products / Categories), then reindex.

The product images are placeholders from the Magentech demo. Replace them before using this store for real.
