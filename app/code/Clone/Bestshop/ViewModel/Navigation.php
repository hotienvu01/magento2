<?php
declare(strict_types=1);

namespace Clone\Bestshop\ViewModel;

use Magento\Catalog\Model\Category;
use Magento\Catalog\Model\ResourceModel\Category\CollectionFactory;
use Magento\Framework\View\Element\Block\ArgumentInterface;
use Magento\Store\Model\StoreManagerInterface;

/**
 * Supplies the store's category tree to the header (vertical "All Categories" menu,
 * search category select and the mobile off-canvas menu).
 */
class Navigation implements ArgumentInterface
{
    /** @var array<int, array>|null */
    private ?array $tree = null;

    public function __construct(
        private readonly CollectionFactory $collectionFactory,
        private readonly StoreManagerInterface $storeManager
    ) {
    }

    /**
     * Top-level categories with up to two nested levels:
     * [['id' => int, 'name' => string, 'url' => string, 'children' => [...]], ...]
     */
    public function getCategoryTree(int $depth = 3): array
    {
        if ($this->tree !== null) {
            return $this->tree;
        }
        $this->tree = [];
        try {
            $store = $this->storeManager->getStore();
            $rootId = (int)$store->getRootCategoryId();
            if (!$rootId) {
                return $this->tree;
            }
            $rootLevel = 1;
            $collection = $this->collectionFactory->create();
            $collection->setStoreId((int)$store->getId())
                ->addAttributeToSelect(['name', 'url_key', 'url_path'])
                ->addAttributeToFilter('is_active', 1)
                ->addAttributeToFilter('include_in_menu', 1)
                ->addPathsFilter([Category::TREE_ROOT_ID . '/' . $rootId . '/'])
                ->addFieldToFilter('level', ['lteq' => $rootLevel + $depth])
                ->addUrlRewriteToResult()
                ->setOrder('level', 'ASC')
                ->setOrder('position', 'ASC');

            $nodes = [];
            /** @var Category $category */
            foreach ($collection as $category) {
                $nodes[(int)$category->getId()] = [
                    'id' => (int)$category->getId(),
                    'parent' => (int)$category->getParentId(),
                    'name' => (string)$category->getName(),
                    'url' => (string)$category->getUrl(),
                    'children' => [],
                ];
            }
            // attach children deepest-first so nested arrays are complete when copied
            foreach (array_reverse(array_keys($nodes), true) as $id) {
                $parent = $nodes[$id]['parent'];
                if ($parent !== $rootId && isset($nodes[$parent])) {
                    array_unshift($nodes[$parent]['children'], $nodes[$id]);
                    unset($nodes[$id]);
                }
            }
            foreach ($nodes as $node) {
                if ($node['parent'] === $rootId) {
                    $this->tree[] = $node;
                }
            }
        } catch (\Exception $e) {
            $this->tree = [];
        }
        return $this->tree;
    }
}
