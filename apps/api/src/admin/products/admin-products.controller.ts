import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiConflictResponse, ApiCookieAuth, ApiNotFoundResponse, ApiOperation, ApiTags, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import type { AuthContext, AuthedRequest } from '../../auth/auth.types';
import { CurrentAuth } from '../../auth/current-auth.decorator';
import { OriginGuard } from '../../auth/guards';
import { Paginated } from '../../common/response.interceptor';
import { actorOf } from '../admin-context';
import { RequirePermission, StaffGuard } from '../staff.guard';
import { CreateCategoryDto, CreateProductDto, ListProductsQuery, UpdateProductDto } from './admin-products.dto';
import { AdminProductsService, type AdminProduct } from './admin-products.service';

@ApiTags('admin · products')
@ApiCookieAuth('ip_session')
@SkipThrottle()
@UseGuards(OriginGuard, StaffGuard)
@Controller({ path: 'admin/products', version: '1' })
export class AdminProductsController {
  constructor(private readonly products: AdminProductsService) {}

  @Get()
  @RequirePermission('products.read')
  @ApiOperation({ summary: 'All products (any status) with prices and options' })
  async list(@Query() q: ListProductsQuery): Promise<Paginated<AdminProduct>> {
    const { items, meta } = await this.products.list(q);
    return new Paginated(items, meta);
  }

  @Get(':id')
  @RequirePermission('products.read')
  @ApiNotFoundResponse({ description: 'PRODUCT_NOT_FOUND' })
  detail(@Param('id') id: string): Promise<AdminProduct> {
    return this.products.detail(id);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('products.write')
  @ApiOperation({ summary: 'Create a product (DRAFT by default) with its standard variant and optional price tiers' })
  @ApiConflictResponse({ description: 'CONFLICT (slug taken)' })
  create(@Body() dto: CreateProductDto, @CurrentAuth() auth: AuthContext, @Req() req: AuthedRequest): Promise<AdminProduct> {
    return this.products.create(dto, actorOf(req, auth));
  }

  @Patch(':id')
  @RequirePermission('products.write')
  @ApiOperation({ summary: 'Edit any subset of fields; `priceTiers`, when present, replaces the whole list' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDATION_ERROR (tiers must be strictly ascending, prices > 0)' })
  update(@Param('id') id: string, @Body() dto: UpdateProductDto, @CurrentAuth() auth: AuthContext, @Req() req: AuthedRequest): Promise<AdminProduct> {
    return this.products.update(id, dto, actorOf(req, auth));
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('products.write')
  remove(@Param('id') id: string, @CurrentAuth() auth: AuthContext, @Req() req: AuthedRequest): Promise<void> {
    return this.products.remove(id, actorOf(req, auth));
  }

  @Post(':id/photos')
  @HttpCode(201)
  @RequirePermission('products.write')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } }))
  addPhoto(@Param('id') id: string, @UploadedFile() file: Express.Multer.File | undefined, @CurrentAuth() auth: AuthContext, @Req() req: AuthedRequest) {
    return this.products.addPhoto(id, file, actorOf(req, auth));
  }

  @Post(':id/photos/:photoId/primary')
  @HttpCode(200)
  @RequirePermission('products.write')
  primary(@Param('id') id: string, @Param('photoId') photoId: string, @CurrentAuth() auth: AuthContext, @Req() req: AuthedRequest) {
    return this.products.changePhoto(id, photoId, true, actorOf(req, auth));
  }

  @Delete(':id/photos/:photoId')
  @RequirePermission('products.write')
  removePhoto(@Param('id') id: string, @Param('photoId') photoId: string, @CurrentAuth() auth: AuthContext, @Req() req: AuthedRequest) {
    return this.products.changePhoto(id, photoId, false, actorOf(req, auth));
  }
}

@ApiTags('admin · products')
@ApiCookieAuth('ip_session')
@SkipThrottle()
@UseGuards(OriginGuard, StaffGuard)
@Controller({ path: 'admin/categories', version: '1' })
export class AdminCategoriesController {
  constructor(private readonly products: AdminProductsService) {}

  @Get()
  @RequirePermission('products.read')
  list() {
    return this.products.categories();
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('products.write')
  create(@Body() dto: CreateCategoryDto, @CurrentAuth() auth: AuthContext, @Req() req: AuthedRequest) {
    return this.products.createCategory(dto.name, actorOf(req, auth));
  }
}
