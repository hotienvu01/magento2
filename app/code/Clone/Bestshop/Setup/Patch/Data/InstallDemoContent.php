<?php
declare(strict_types=1);

namespace Clone\Bestshop\Setup\Patch\Data;

use Magento\Cms\Api\BlockRepositoryInterface;
use Magento\Cms\Api\PageRepositoryInterface;
use Magento\Cms\Model\BlockFactory;
use Magento\Cms\Model\PageFactory;
use Magento\Framework\App\Config\Storage\WriterInterface;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Component\ComponentRegistrar;
use Magento\Framework\Component\ComponentRegistrarInterface;
use Magento\Framework\Filesystem\Driver\File;
use Magento\Framework\Setup\ModuleDataSetupInterface;
use Magento\Framework\Setup\Patch\DataPatchInterface;
use Magento\Theme\Model\ResourceModel\Theme\CollectionFactory as ThemeCollectionFactory;
use Magento\Theme\Model\Theme\Registration as ThemeRegistration;
use Psr\Log\LoggerInterface;

/**
 * Installs the BestShop clone storefront content:
 *  - CMS blocks "bestshop-main-menu" and "bestshop-vertical-menu"
 *  - home page ("home") content built from Catalog Products List widgets
 *  - assigns the Clone/bestshop theme as the default storefront theme
 *  - sets the footer copyright line
 */
class InstallDemoContent implements DataPatchInterface
{
    private const THEME_PATH = 'frontend/Clone/bestshop';

    public function __construct(
        private readonly ModuleDataSetupInterface $moduleDataSetup,
        private readonly BlockFactory $blockFactory,
        private readonly BlockRepositoryInterface $blockRepository,
        private readonly PageFactory $pageFactory,
        private readonly PageRepositoryInterface $pageRepository,
        private readonly ComponentRegistrarInterface $componentRegistrar,
        private readonly File $file,
        private readonly WriterInterface $configWriter,
        private readonly ThemeCollectionFactory $themeCollectionFactory,
        private readonly ThemeRegistration $themeRegistration,
        private readonly LoggerInterface $logger
    ) {
    }

    public function apply(): self
    {
        $this->moduleDataSetup->getConnection()->startSetup();

        $this->saveBlock('bestshop-main-menu', 'BestShop - Main Menu', $this->read('main-menu.html'));
        $this->saveBlock('bestshop-vertical-menu', 'BestShop - Vertical Menu (fallback)', $this->read('vertical-menu.html'));
        $this->saveHomePage($this->read('home.html'));
        $this->assignTheme();
        $this->configWriter->save(
            'design/footer/copyright',
            'Bestshop © ' . date('Y') . ' Demo Store. All Rights Reserved.',
            ScopeConfigInterface::SCOPE_TYPE_DEFAULT,
            0
        );

        $this->moduleDataSetup->getConnection()->endSetup();
        return $this;
    }

    private function read(string $fileName): string
    {
        $dir = $this->componentRegistrar->getPath(ComponentRegistrar::MODULE, 'Clone_Bestshop');
        return (string)$this->file->fileGetContents($dir . '/Setup/content/' . $fileName);
    }

    private function saveBlock(string $identifier, string $title, string $content): void
    {
        $block = $this->blockFactory->create()->load($identifier, 'identifier');
        $block->setIdentifier($identifier)
            ->setTitle($title)
            ->setContent($content)
            ->setIsActive(true);
        if (!$block->getId()) {
            $block->setStores([0]);
        }
        $this->blockRepository->save($block);
    }

    private function saveHomePage(string $content): void
    {
        $page = $this->pageFactory->create()->load('home', 'identifier');
        if (!$page->getId()) {
            $page->setIdentifier('home')->setStores([0]);
        }
        $page->setTitle('Home Page')
            ->setContentHeading('')
            ->setPageLayout('1column')
            ->setContent($content)
            ->setIsActive(true);
        $this->pageRepository->save($page);
    }

    private function assignTheme(): void
    {
        try {
            // Themes are normally registered after data patches run; make sure ours exists now.
            $this->themeRegistration->register();
            $theme = $this->themeCollectionFactory->create()->getThemeByFullPath(self::THEME_PATH);
            if ($theme && $theme->getId()) {
                $this->configWriter->save(
                    'design/theme/theme_id',
                    (string)$theme->getId(),
                    ScopeConfigInterface::SCOPE_TYPE_DEFAULT,
                    0
                );
            }
        } catch (\Throwable $e) {
            $this->logger->warning('Clone_Bestshop: could not assign theme automatically: ' . $e->getMessage());
        }
    }

    public static function getDependencies(): array
    {
        return [];
    }

    public function getAliases(): array
    {
        return [];
    }
}
