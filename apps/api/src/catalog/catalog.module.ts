import { Module } from '@nestjs/common';
import { CatalogPhotosController } from './catalog-photos.controller';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

@Module({ controllers: [CatalogController, CatalogPhotosController], providers: [CatalogService], exports: [CatalogService] })
export class CatalogModule {}
