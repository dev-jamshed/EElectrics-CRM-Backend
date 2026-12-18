import { Global, Module } from "@nestjs/common";
import { MailTransportService } from "./mail-transport.service";
import { PrismaService } from "./prisma.service";

@Global()
@Module({
  providers: [PrismaService, MailTransportService],
  exports: [PrismaService, MailTransportService]
})
export class CommonModule {}

