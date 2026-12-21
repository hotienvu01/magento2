<?php
declare(strict_types=1);

namespace Clone\BestshopSampleData\Model;

use Magento\Catalog\Api\CategoryRepositoryInterface;
use Magento\Catalog\Api\ProductRepositoryInterface;
use Magento\Catalog\Model\Category;
use Magento\Catalog\Model\CategoryFactory;
use Magento\Catalog\Model\Product;
use Magento\Catalog\Model\Product\Action as ProductAction;
use Magento\Catalog\Model\Product\Attribute\Source\Status;
use Magento\Catalog\Model\Product\Type;
use Magento\Catalog\Model\Product\Visibility;
use Magento\Catalog\Model\ProductFactory;
use Magento\Catalog\Model\ResourceModel\Category\CollectionFactory as CategoryCollectionFactory;
use Magento\Cms\Model\BlockFactory;
use Magento\Cms\Model\PageFactory;
use Magento\Framework\App\Cache\Manager as CacheManager;
use Magento\Framework\App\Filesystem\DirectoryList;
use Magento\Framework\Component\ComponentRegistrar;
use Magento\Framework\Component\ComponentRegistrarInterface;
use Magento\Framework\Exception\LocalizedException;
use Magento\Framework\Exception\NoSuchEntityException;
use Magento\Framework\Filesystem;
use Magento\Framework\Filesystem\Driver\File;
use Magento\Framework\Serialize\Serializer\Json;
use Magento\Indexer\Model\Indexer\CollectionFactory as IndexerCollectionFactory;
use Magento\Review\Model\RatingFactory;
use Magento\Review\Model\ResourceModel\Rating\Option\CollectionFactory as RatingOptionCollectionFactory;
use Magento\Review\Model\ResourceModel\Review\CollectionFactory as ReviewCollectionFactory;
use Magento\Review\Model\Review;
use Magento\Review\Model\ReviewFactory;
use Magento\Store\Model\Store;
use Magento\Store\Model\StoreManagerInterface;

/**
 * Builds a demo catalog close to the SM BestShop demo so every block of the theme has content:
 * a three-level category tree (vertical menu, mega menu, search select), products with images,
 * sale prices and deal end dates, star reviews, and a home page whose widgets each read their
 * own category. Every step skips what already exists, so the installer can run again safely.
 */
class Installer
{
    private const MODULE = 'Clone_BestshopSampleData';
    private const SKU_PREFIX = 'BS-';
    private const MEDIA_IMPORT_DIR = 'import/bestshop';
    private const RATING_CODE = 'Quality';

    private const REVIEW_TEXTS = [
        5 => ['Excellent', 'Exactly as described and arrived quickly. Very happy with it.'],
        4 => ['Very good', 'Good quality for the price. Would buy again.'],
        3 => ['Okay', 'Does the job, but there is room for improvement.'],
        2 => ['Not great', 'Works, but I expected better build quality.'],
        1 => ['Disappointed', 'Did not meet my expectations.'],
    ];
    private const NICKNAMES = ['Anna', 'Minh', 'John', 'Linh', 'David', 'Sophie', 'Khoa', 'Emma'];

    /** @var callable(string):void */
    private $log;

    /** @var array<string,int> category path (url keys joined by "/") => id */
    private array $categoryIds = [];

    public function __construct(
        private readonly StoreManagerInterface $storeManager,
        private readonly ComponentRegistrarInterface $componentRegistrar,
        private readonly File $file,
        private readonly Filesystem $filesystem,
        private readonly Json $json,
        private readonly CategoryFactory $categoryFactory,
        private readonly CategoryRepositoryInterface $categoryRepository,
        private readonly CategoryCollectionFactory $categoryCollectionFactory,
        private readonly ProductFactory $productFactory,
        private readonly ProductRepositoryInterface $productRepository,
        private readonly ProductAction $productAction,
        private readonly RatingFactory $ratingFactory,
        private readonly RatingOptionCollectionFactory $ratingOptionCollectionFactory,
        private readonly ReviewFactory $reviewFactory,
        private readonly ReviewCollectionFactory $reviewCollectionFactory,
        private readonly PageFactory $pageFactory,
        private readonly BlockFactory $blockFactory,
        private readonly IndexerCollectionFactory $indexerCollectionFactory,
        private readonly CacheManager $cacheManager
    ) {
    }

    /**
     * @param callable(string):void $log
     */
    public function install(callable $log, bool $reindex = true): void
    {
        $this->log = $log;
        $this->storeManager->setCurrentStore(Store::DEFAULT_STORE_ID);

        $catalog = $this->json->unserialize($this->readFixture('catalog.json'));
        $store = $this->storeManager->getDefaultStoreView();
        if (!$store) {
            throw new LocalizedException(__('No default store view found.'));
        }

        $this->installCategories($catalog['categories'], (int)$store->getRootCategoryId());
        $ratingOptions = $this->prepareRating((int)$store->getId());
        $this->installProducts($catalog['products'], (int)$store->getWebsiteId(), (int)$store->getId(), $ratingOptions);
        $this->installCmsContent();

        if ($reindex) {
            $this->reindex();
        }
        $this->cacheManager->clean($this->cacheManager->getAvailableTypes());
        ($this->log)('Cache cleaned. Done.');
    }

    // ------------------------------------------------------------------ categories

    private function installCategories(array $nodes, int $rootId): void
    {
        $created = 0;
        $this->walkCategories($nodes, $rootId, '', $created);
        ($this->log)(sprintf('Categories: %d created, %d total.', $created, count($this->categoryIds)));
    }

    private function walkCategories(array $nodes, int $parentId, string $parentPath, int &$created): void
    {
        foreach (array_values($nodes) as $position => $node) {
            $path = ltrim($parentPath . '/' . $node['key'], '/');
            $id = $this->findCategory($parentId, $node['key']);
            if ($id === null) {
                /** @var Category $category */
                $category = $this->categoryFactory->create();
                $category->setStoreId(Store::DEFAULT_STORE_ID)
                    ->setParentId($parentId)
                    ->setName($node['name'])
                    ->setUrlKey($node['key'])
                    ->setIsActive(true)
                    ->setIncludeInMenu($node['menu'] ?? true)
                    ->setIsAnchor(true)
                    ->setDisplayMode(Category::DM_PRODUCT)
                    ->setPosition($position + 1);
                $id = (int)$this->categoryRepository->save($category)->getId();
                $created++;
            }
            $this->categoryIds[$path] = $id;
            if (!empty($node['children'])) {
                $this->walkCategories($node['children'], $id, $path, $created);
            }
        }
    }

    private function findCategory(int $parentId, string $urlKey): ?int
    {
        $collection = $this->categoryCollectionFactory->create()
            ->setStoreId(Store::DEFAULT_STORE_ID)
            ->addFieldToFilter('parent_id', $parentId)
            ->addAttributeToFilter('url_key', $urlKey)
            ->setPageSize(1);
        $id = (int)$collection->getFirstItem()->getId();
        return $id ?: null;
    }

    private function categoryId(string $path): int
    {
        if (!isset($this->categoryIds[$path])) {
            throw new LocalizedException(__('Unknown demo category "%1".', $path));
        }
        return $this->categoryIds[$path];
    }

    // ------------------------------------------------------------------ ratings & reviews

    /**
     * Makes the "Quality" rating visible on the storefront and returns [stars => option_id].
     *
     * @return array<int,int>
     */
    private function prepareRating(int $storeId): array
    {
        $rating = $this->ratingFactory->create()->load(self::RATING_CODE, 'rating_code');
        if (!$rating->getId()) {
            throw new LocalizedException(__('Rating "%1" not found.', self::RATING_CODE));
        }
        $stores = array_map('intval', (array)$rating->getResource()->getStores((int)$rating->getId()));
        if (!in_array($storeId, $stores, true) || !$rating->getIsActive()) {
            $rating->setStores(array_values(array_unique(array_merge($stores, [$storeId]))))
                ->setIsActive(1)
                ->save();
            ($this->log)(sprintf('Rating "%s" enabled for store %d.', self::RATING_CODE, $storeId));
        }

        $options = [];
        $collection = $this->ratingOptionCollectionFactory->create()->addRatingFilter((int)$rating->getId());
        foreach ($collection as $option) {
            $options[(int)$option->getValue()] = (int)$option->getId();
        }
        $options['rating_id'] = (int)$rating->getId();
        return $options;
    }

    private function addReviews(int $productId, array $stars, int $storeId, array $ratingOptions): void
    {
        $existing = $this->reviewCollectionFactory->create()
            ->addEntityFilter('product', $productId)
            ->getSize();
        if ($existing > 0 || !$stars) {
            return;
        }
        foreach (array_values($stars) as $i => $value) {
            $value = max(1, min(5, (int)$value));
            [$title, $detail] = self::REVIEW_TEXTS[$value];
            /** @var Review $review */
            $review = $this->reviewFactory->create();
            $review->setEntityId($review->getEntityIdByCode(Review::ENTITY_PRODUCT_CODE))
                ->setEntityPkValue($productId)
                ->setStatusId(Review::STATUS_APPROVED)
                ->setTitle($title)
                ->setDetail($detail)
                ->setNickname(self::NICKNAMES[($productId + $i) % count(self::NICKNAMES)])
                ->setStoreId($storeId)
                ->setStores([$storeId])
                ->save();
            $this->ratingFactory->create()
                ->setRatingId($ratingOptions['rating_id'])
                ->setReviewId($review->getId())
                ->addOptionVote($ratingOptions[$value], $productId);
            $review->aggregate();
        }
    }

    // ------------------------------------------------------------------ products

    private function installProducts(array $rows, int $websiteId, int $storeId, array $ratingOptions): void
    {
        $media = $this->filesystem->getDirectoryWrite(DirectoryList::MEDIA);
        $fixtureDir = $this->fixtureDir() . '/images/';
        $created = 0;
        $updated = 0;

        foreach ($rows as $row) {
            $sku = self::SKU_PREFIX . $this->slug($row['name']);
            $dealDates = $this->dealDates($row);
            try {
                $existing = $this->productRepository->get($sku, false, Store::DEFAULT_STORE_ID);
                if ($dealDates) {
                    // keep the "Deals Of The Day" countdowns running on every re-run
                    $this->productAction->updateAttributes([(int)$existing->getId()], $dealDates, Store::DEFAULT_STORE_ID);
                    $updated++;
                }
                $this->addReviews((int)$existing->getId(), $row['ratings'] ?? [], $storeId, $ratingOptions);
                continue;
            } catch (NoSuchEntityException) {
                // create it below
            }

            $categoryIds = array_map(fn (string $path) => $this->categoryId($path), $row['categories']);
            /** @var Product $product */
            $product = $this->productFactory->create();
            $product->setStoreId(Store::DEFAULT_STORE_ID)
                ->setTypeId(Type::TYPE_SIMPLE)
                ->setAttributeSetId($product->getDefaultAttributeSetId())
                ->setSku($sku)
                ->setName($row['name'])
                ->setUrlKey($this->slug($row['name']))
                ->setPrice((float)$row['price'])
                ->setWeight(1)
                ->setTaxClassId(2)
                ->setVisibility(Visibility::VISIBILITY_BOTH)
                ->setStatus(Status::STATUS_ENABLED)
                ->setWebsiteIds([$websiteId])
                ->setCategoryIds($categoryIds)
                ->setShortDescription($this->shortDescription($row['name']))
                ->setDescription($this->description($row['name']))
                ->setStockData(['use_config_manage_stock' => 1, 'qty' => 100, 'is_qty_decimal' => 0, 'is_in_stock' => 1])
                ->setQuantityAndStockStatus(['qty' => 100, 'is_in_stock' => 1]);

            if (isset($row['special'])) {
                $product->setSpecialPrice((float)$row['special']);
            }
            foreach ($dealDates as $code => $value) {
                $product->setData($code, $value);
            }
            if (!empty($row['new'])) {
                $product->setNewsFromDate(date('Y-m-d'))->setNewsToDate(date('Y-m-d', strtotime('+60 days')));
            }

            $target = self::MEDIA_IMPORT_DIR . '/' . $row['image'];
            if (!$media->isFile($target)) {
                $media->writeFile($target, $this->file->fileGetContents($fixtureDir . $row['image']));
            }
            $product->addImageToMediaGallery(
                $media->getAbsolutePath($target),
                ['image', 'small_image', 'thumbnail'],
                false,
                false
            );
            $product->save();
            $created++;

            $this->addReviews((int)$product->getId(), $row['ratings'] ?? [], $storeId, $ratingOptions);
        }
        ($this->log)(sprintf('Products: %d created, %d deal dates refreshed, %d in fixture.', $created, $updated, count($rows)));
    }

    /**
     * Products with "deal_days" get a sale window that starts today, which drives the countdown.
     */
    private function dealDates(array $row): array
    {
        if (!isset($row['special'], $row['deal_days'])) {
            return [];
        }
        return [
            'special_from_date' => date('Y-m-d'),
            'special_to_date' => date('Y-m-d', strtotime('+' . (int)$row['deal_days'] . ' days')),
        ];
    }

    private function shortDescription(string $name): string
    {
        return sprintf('<p>%s - demo product for the BestShop theme preview.</p>', htmlspecialchars($name));
    }

    private function description(string $name): string
    {
        $safe = htmlspecialchars($name);
        return '<p>The ' . $safe . ' combines a clean design with dependable everyday performance. '
            . 'It is part of the demo catalog used to preview the BestShop storefront layout.</p>'
            . '<ul><li>Free shipping on orders over $99</li><li>30 days money back guarantee</li>'
            . '<li>1 year manufacturer warranty</li></ul>';
    }

    // ------------------------------------------------------------------ CMS

    private function installCmsContent(): void
    {
        $home = $this->pageFactory->create()->load('home', 'identifier');
        if (!$home->getId()) {
            throw new LocalizedException(__('CMS page "home" not found. Run setup:upgrade first.'));
        }
        $content = preg_replace_callback(
            '/__CATID:([a-z0-9\/-]+)__/',
            fn (array $m) => (string)$this->categoryId($m[1]),
            $this->readFixture('home.html')
        );
        $home->setContent($content)->save();

        $menu = $this->blockFactory->create()->load('bestshop-main-menu', 'identifier');
        if ($menu->getId()) {
            $menu->setContent($this->readFixture('main-menu.html'))->save();
        }

        $about = $this->pageFactory->create()->load('about-us', 'identifier');
        if (!$about->getId()) {
            $about->setIdentifier('about-us')
                ->setTitle('About Us')
                ->setPageLayout('1column')
                ->setIsActive(true)
                ->setStores([Store::DEFAULT_STORE_ID])
                ->setContent(
                    '<p>BestShop is a demo store used to preview the theme layout. '
                    . 'Products, prices and reviews on this site are sample data.</p>'
                )
                ->save();
        }
        ($this->log)('CMS: home page widgets linked to demo categories, main menu links updated.');
    }

    // ------------------------------------------------------------------ helpers

    private function reindex(): void
    {
        foreach ($this->indexerCollectionFactory->create()->getItems() as $indexer) {
            try {
                $indexer->reindexAll();
                ($this->log)('Reindexed ' . $indexer->getId());
            } catch (\Throwable $e) {
                ($this->log)(sprintf('<comment>Reindex of %s failed: %s</comment>', $indexer->getId(), $e->getMessage()));
            }
        }
    }

    private function fixtureDir(): string
    {
        return $this->componentRegistrar->getPath(ComponentRegistrar::MODULE, self::MODULE) . '/fixtures';
    }

    private function readFixture(string $name): string
    {
        return (string)$this->file->fileGetContents($this->fixtureDir() . '/' . $name);
    }

    private function slug(string $value): string
    {
        return trim((string)preg_replace('/[^a-z0-9]+/', '-', strtolower(str_replace('&', '', $value))), '-');
    }
}
