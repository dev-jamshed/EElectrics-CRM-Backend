import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { BulkUpdateClientsDto, UpsertClientDto } from "./dto";

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q?: string) {
    const clients = await this.prisma.client.findMany({
      where: q
        ? {
            OR: [
              { firstName: { contains: q } },
              { lastName: { contains: q } },
              { email: { contains: q } },
              { phone: { contains: q } },
              { company: { contains: q } }
            ]
          }
        : undefined,
      include: {
        documents: {
          where: { caseFileId: null },
          select: { type: true }
        },
        caseFiles: {
          include: {
            documents: {
              select: { type: true }
            }
          }
        },
        _count: {
          select: {
            documents: true,
            caseFiles: true
          }
        }
      },
      orderBy: { updatedAt: "desc" }
    });

    return clients.map((client) => {
      const totals = {
        bookings: 0,
        invoices: 0,
        quotations: 0
      };
      const allDocuments = [
        ...client.documents,
        ...client.caseFiles.flatMap((file) => file.documents)
      ];
      for (const doc of allDocuments) {
        if (doc.type === "BOOKING") totals.bookings += 1;
        if (doc.type === "INVOICE") totals.invoices += 1;
        if (doc.type === "QUOTATION") totals.quotations += 1;
      }

      const { documents, caseFiles, ...rest } = client;
      return { ...rest, totals };
    });
  }

  async detail(id: string) {
    const client = await this.prisma.client.findUnique({
      where: { id },
      include: {
        caseFiles: {
          include: {
            documents: {
              include: { lineItems: true },
              orderBy: { createdAt: "desc" }
            }
          },
          orderBy: { updatedAt: "desc" }
        },
        documents: {
          where: { caseFileId: null },
          include: { lineItems: true },
          orderBy: { createdAt: "desc" }
        }
      }
    });

    if (!client) throw new NotFoundException("Client not found");

    const totals = {
      bookings: 0,
      invoices: 0,
      quotations: 0
    };

    const allDocuments = [
      ...client.documents,
      ...client.caseFiles.flatMap((file) => file.documents)
    ];

    for (const doc of allDocuments) {
      if (doc.type === "BOOKING") totals.bookings += 1;
      if (doc.type === "INVOICE") totals.invoices += 1;
      if (doc.type === "QUOTATION") totals.quotations += 1;
    }

    return { ...client, totals };
  }

  create(dto: UpsertClientDto) {
    return this.prisma.client.create({
      data: {
        firstName: dto.firstName,
        lastName: dto.lastName,
        email: dto.email,
        phone: dto.phone,
        company: dto.company,
        notes: dto.notes
      }
    });
  }

  update(id: string, dto: UpsertClientDto) {
    return this.prisma.client.update({
      where: { id },
      data: {
        firstName: dto.firstName,
        lastName: dto.lastName,
        email: dto.email,
        phone: dto.phone,
        company: dto.company,
        notes: dto.notes
      }
    });
  }

  async remove(id: string) {
    const existing = await this.prisma.client.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException("Client not found");

    await this.bulkRemove([id]);
    return { id, deleted: true };
  }

  async bulkUpdate(dto: BulkUpdateClientsDto) {
    const ids = Array.from(new Set(dto.ids.map((id) => id.trim()).filter(Boolean)));
    if (!ids.length) throw new BadRequestException("No client IDs provided");

    const data: { company?: string | null; notes?: string | null } = {};
    if (dto.company !== undefined) data.company = dto.company.trim() || null;
    if (dto.notes !== undefined) data.notes = dto.notes.trim() || null;
    if (!Object.keys(data).length) {
      throw new BadRequestException("Specify at least one field to update");
    }

    const result = await this.prisma.client.updateMany({
      where: { id: { in: ids } },
      data
    });

    return { updatedCount: result.count, ids };
  }

  async bulkRemove(rawIds: string[]) {
    const ids = Array.from(new Set(rawIds.map((id) => id.trim()).filter(Boolean)));
    if (!ids.length) throw new BadRequestException("No client IDs provided");

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.caseFile.updateMany({ where: { clientId: { in: ids } }, data: { clientId: null } });
      await tx.document.updateMany({ where: { clientId: { in: ids } }, data: { clientId: null } });
      await tx.emailThread.updateMany({ where: { clientId: { in: ids } }, data: { clientId: null } });
      return tx.client.deleteMany({ where: { id: { in: ids } } });
    });

    return { deletedCount: result.count, ids };
  }
}
