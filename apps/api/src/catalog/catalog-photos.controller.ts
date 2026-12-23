import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';

/** Public product photos. A photo never changes (new file, new id), so it is cached for a long time. */
@ApiTags('catalog')
@SkipThrottle()
@Controller({ path: 'catalog/photos', version: '1' })
export class CatalogPhotosController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':id')
  async photo(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const p = await this.prisma.productPhoto.findUnique({ where: { id } });
    if (!p) throw new NotFoundException({ code: 'PHOTO_NOT_FOUND', message: 'Photo not found' });
    res.setHeader('Content-Type', p.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(Buffer.from(p.content));
  }
}
