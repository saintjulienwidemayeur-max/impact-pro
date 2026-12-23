import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PageQuery } from '../common/pagination';

export class ListMailQuery extends PageQuery {
  @IsOptional()
  @IsIn(['INBOX', 'STARRED', 'SENT', 'DRAFT', 'ARCHIVE', 'TRASH'])
  folder?: 'INBOX' | 'STARRED' | 'SENT' | 'DRAFT' | 'ARCHIVE' | 'TRASH';

  @IsOptional()
  @IsString()
  mailboxId?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  unread?: string;
}

export class DraftDto {
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsEmail({}, { each: true, message: 'Adresse e-mail invalide' }) to?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsEmail({}, { each: true, message: 'Adresse e-mail invalide' }) cc?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsEmail({}, { each: true, message: 'Adresse e-mail invalide' }) bcc?: string[];
  @IsOptional() @IsString() mailboxId?: string;
  @IsOptional() @IsString() @MaxLength(250) subject?: string;
  @IsOptional() @IsString() @MaxLength(100_000) text?: string;
  /** Only when creating: the message answered (threading) or forwarded (attachments copied). */
  @IsOptional() @IsString() replyToId?: string;
  @IsOptional() @IsString() forwardOfId?: string;
}

export class FlagsDto {
  @IsOptional() @IsBoolean() isRead?: boolean;
  @IsOptional() @IsBoolean() starred?: boolean;
}

export class MailboxDto {
  @IsString() @MinLength(1) @MaxLength(60) name!: string;
  /** Only when creating. */
  @IsOptional() @Matches(/^[a-z0-9]+([._-][a-z0-9]+)*$/i, { message: 'Lettres, chiffres, point, tiret (ex. : ventes)' }) @MaxLength(64) localPart?: string;
  @IsOptional() @IsString() @MaxLength(1000) signature?: string;
}

export class PushSubscribeDto {
  @Matches(/^https:\/\//) @MaxLength(1000) endpoint!: string;
  @IsString() @MaxLength(200) p256dh!: string;
  @IsString() @MaxLength(100) auth!: string;
}

export class PushUnsubscribeDto {
  @IsString() @MaxLength(1000) endpoint!: string;
}
