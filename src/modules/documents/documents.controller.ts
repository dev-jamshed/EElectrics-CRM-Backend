import { Body, Controller, Delete, Get, Param, Post, Put, Query } from "@nestjs/common";
import { BulkDeleteDocumentsDto, BulkUpdateDocumentsDto, CloneDocumentDto, CreateDocumentDto, DocumentTypeValue, RecordPaymentDto, UpdateDocumentDto } from "./dto";
import { DocumentsService } from "./documents.service";

@Controller("documents")
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  list(
    @Query("type") type?: DocumentTypeValue,
    @Query("status") status?: string,
    @Query("q") q?: string,
    @Query("clientId") clientId?: string
  ) {
    return this.documents.list({ type, status, q, clientId });
  }

  @Get(":id")
  detail(@Param("id") id: string) {
    return this.documents.detail(id);
  }

  @Post("bulk-update")
  bulkUpdate(@Body() dto: BulkUpdateDocumentsDto) {
    return this.documents.bulkUpdate(dto);
  }

  @Post("bulk-delete")
  bulkRemove(@Body() dto: BulkDeleteDocumentsDto) {
    return this.documents.bulkRemove(dto.ids);
  }

  @Post()
  create(@Body() dto: CreateDocumentDto) {
    return this.documents.create(dto);
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() dto: UpdateDocumentDto) {
    return this.documents.update(id, dto);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.documents.remove(id);
  }

  @Post(":id/clone")
  cloneAsRevision(@Param("id") id: string, @Body() dto: CloneDocumentDto) {
    return this.documents.cloneAsRevision(id, dto);
  }

  @Post(":id/mark-paid")
  markPaid(@Param("id") id: string) {
    return this.documents.markPaid(id);
  }

  @Post(":id/payments")
  recordPayment(@Param("id") id: string, @Body() dto: RecordPaymentDto) {
    return this.documents.recordPayment(id, dto);
  }

  @Post(":id/send")
  markSent(@Param("id") id: string) {
    return this.documents.markSent(id);
  }

}
