// Temporary, non-interactive views of a private snapshot. Never open the
// subject itself, follow links in a document, or export embedded attachments.
#import <PDFKit/PDFKit.h>
#import <ImageIO/ImageIO.h>

static BOOL saveImage(CGImageRef image, NSString *path) {
    if (!image) return NO;
    for (NSNumber *quality in @[@0.87, @0.68, @0.45, @0.25]) {
        NSMutableData *data = [NSMutableData data];
        CGImageDestinationRef out = CGImageDestinationCreateWithData(
            (__bridge CFMutableDataRef)data, CFSTR("public.jpeg"), 1, NULL);
        if (!out) return NO;
        NSDictionary *options = @{(__bridge NSString *)kCGImageDestinationLossyCompressionQuality:quality};
        CGImageDestinationAddImage(out, image, (__bridge CFDictionaryRef)options);
        BOOL ok = CGImageDestinationFinalize(out);
        CFRelease(out);
        if (ok && data.length < 1000000)
            return [data writeToFile:path options:NSDataWritingWithoutOverwriting error:nil];
    }
    return NO;
}

static BOOL sizeImage(NSURL *source, NSString *folder) {
    CGImageSourceRef src = CGImageSourceCreateWithURL((__bridge CFURLRef)source, NULL);
    if (!src) return NO;
    NSDictionary *options = @{
        (__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways:@YES,
        (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform:@YES,
        (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize:@2200
    };
    CGImageRef image = CGImageSourceCreateThumbnailAtIndex(src, 0, (__bridge CFDictionaryRef)options);
    CFRelease(src);
    BOOL ok = saveImage(image, [folder stringByAppendingPathComponent:@"1.jpg"]);
    if (image) CGImageRelease(image);
    return ok;
}

// Positive = last page, zero = use the original, negative = failed.
// Keep the display box, page rotation and handwritten PDF annotations.
int mw_pages(const char *snapshot, const char *destination, bool pdf, bool large,
             void *token, bool (*cancelled)(void *)) {
    @autoreleasepool {
        CGContextRef sheet = NULL;
        @try {
            NSURL *source = [NSURL fileURLWithPath:@(snapshot)];
            NSString *folder = @(destination);
            if (!pdf) return sizeImage(source, folder) ? 1 : -1;
            PDFDocument *doc = [[PDFDocument alloc] initWithURL:source];
            if (doc.isLocked || !doc.pageCount || doc.pageCount > INT_MAX) return -1;
            if (!large && doc.pageCount <= 12) return 0;
            CGColorSpaceRef rgb = CGColorSpaceCreateDeviceRGB();
            sheet = CGBitmapContextCreate(NULL, 1440, 2080, 8, 0, rgb, (CGBitmapInfo)kCGImageAlphaNoneSkipLast);
            CGColorSpaceRelease(rgb);
            if (!sheet) return -1;
            NSMutableString *guide = [NSMutableString string];
            for (NSUInteger i=0; i<doc.pageCount; ++i) {
                @autoreleasepool {
                    if (cancelled(token)) return -1;
                    PDFPage *page = [doc pageAtIndex:i];
                    NSString *name = [NSString stringWithFormat:@"%lu.jpg", (unsigned long)i+1];
                    NSString *path = [folder stringByAppendingPathComponent:name];
                    NSImage *thumbnail = [page thumbnailOfSize:NSMakeSize(2100,2100) forBox:kPDFDisplayBoxCropBox];
                    CGImageRef image = [thumbnail CGImageForProposedRect:NULL context:nil hints:nil];
                    if (!saveImage(image,path)) {
                        thumbnail = [page thumbnailOfSize:NSMakeSize(1300,1300) forBox:kPDFDisplayBoxCropBox];
                        image = [thumbnail CGImageForProposedRect:NULL context:nil hints:nil];
                        if (!saveImage(image,path)) return -1;
                    }

                    // Twelve-page contact sheets let the teacher skim a handwritten
                    // notebook even when there is no embedded text to navigate by.
                    NSUInteger slot = i % 12;
                    if (slot == 0) {
                        CGContextSetRGBFillColor(sheet, 0.87, 0.87, 0.87, 1);
                        CGContextFillRect(sheet, CGRectMake(0,0,1440,2080));
                    }
                    CGFloat w = CGImageGetWidth(image), h = CGImageGetHeight(image);
                    CGFloat ratio = MIN(472/w,512/h);
                    CGRect box = CGRectMake(480*(slot%3)+(480-w*ratio)/2,
                                            520*(3-slot/3)+(520-h*ratio)/2, w*ratio, h*ratio);
                    CGContextDrawImage(sheet, box, image);
                    if (slot == 11 || i+1 == doc.pageCount) {
                        CGImageRef overview = CGBitmapContextCreateImage(sheet);
                        NSString *key = [NSString stringWithFormat:@"overview-%lu.jpg", (unsigned long)i/12+1];
                        BOOL saved = saveImage(overview, [folder stringByAppendingPathComponent:key]);
                        if (overview) CGImageRelease(overview);
                        if (!saved) return -1;
                    }

                    // Short navigation hints only. Images remain authoritative for math.
                    NSString *hint = page.string ?: @"";
                    if (hint.length > 100) hint = [hint substringWithRange:[hint rangeOfComposedCharacterSequencesForRange:NSMakeRange(0,100)]];
                    hint = [[hint componentsSeparatedByCharactersInSet:[NSCharacterSet newlineCharacterSet]] componentsJoinedByString:@" "];
                    [guide appendFormat:@"%@  %@\n", name, hint];
                    if (i%100 == 99 || i+1 == doc.pageCount) {
                        NSString *index = [NSString stringWithFormat:@"pages-%lu.md", (unsigned long)(i/100+1)];
                        if (![guide writeToFile:[folder stringByAppendingPathComponent:index] atomically:NO encoding:NSUTF8StringEncoding error:nil]) return -1;
                        [guide setString:@""];
                    }
                }
            }
            return (int)doc.pageCount;
        } @catch (NSException *exception) {
            return -1;
        } @finally {
            if (sheet) CGContextRelease(sheet);
        }
    }
}
