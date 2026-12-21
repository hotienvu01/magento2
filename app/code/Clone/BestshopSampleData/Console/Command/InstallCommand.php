<?php
declare(strict_types=1);

namespace Clone\BestshopSampleData\Console\Command;

use Clone\BestshopSampleData\Model\Installer;
use Magento\Framework\App\Area;
use Magento\Framework\App\State;
use Magento\Framework\Console\Cli;
use Magento\Framework\Exception\LocalizedException;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * bin/magento bestshop:sampledata:install [--no-reindex]
 *
 * Safe to run more than once: existing categories, products and reviews are kept.
 */
class InstallCommand extends Command
{
    private const OPTION_NO_REINDEX = 'no-reindex';

    public function __construct(
        private readonly State $appState,
        private readonly Installer $installer
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->setName('bestshop:sampledata:install')
            ->setDescription('Create demo categories, products, reviews and home page links for the BestShop theme')
            ->addOption(self::OPTION_NO_REINDEX, null, InputOption::VALUE_NONE, 'Skip the full reindex at the end');
        parent::configure();
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        try {
            $this->appState->setAreaCode(Area::AREA_ADMINHTML);
        } catch (LocalizedException) {
            // area already set
        }

        $log = static function (string $message) use ($output): void {
            $output->writeln($message);
        };

        try {
            $this->installer->install($log, !$input->getOption(self::OPTION_NO_REINDEX));
        } catch (\Throwable $e) {
            $output->writeln('<error>' . $e->getMessage() . '</error>');
            return Cli::RETURN_FAILURE;
        }
        return Cli::RETURN_SUCCESS;
    }
}
