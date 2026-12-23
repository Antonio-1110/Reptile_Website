"""
One short video per listing (a feeding, the animal handled, equipment working).

Only MP4 and QuickTime (.mov) files are taken: that's what phones record, and both are ISO base media
files whose length is written in the `mvhd` box, so it can be checked here without a video library.
Storage and bandwidth cost money, so the size and length are capped (LISTING_VIDEO_MAX_MB,
LISTING_VIDEO_MAX_SECONDS) and the file is stored with the listing's photos, which go with it.

Phones write where a video was filmed into its metadata (QuickTime `©xyz` and `meta` boxes). Those
boxes are blanked out before the file is stored: zeroed and renamed to `free` (a box players skip), which
keeps every offset in the file valid, so a seller's home isn't published with their video.
"""
import struct

# Boxes whose children are boxes; only these are walked looking for metadata.
CONTAINERS = {b'moov', b'trak', b'mdia', b'minf', b'stbl', b'edts', b'dinf'}
# Metadata boxes that can hold a location (and the camera, owner and dates): blanked out.
METADATA = {b'udta', b'meta'}
MAX_DURATION_SANE = 24 * 3600


class VideoError(ValueError):
    pass


def _boxes(data, start, end):
    """(type, box start, payload start, box end) for each box between start and end."""
    position = start
    while position + 8 <= end:
        size, kind = struct.unpack('>I4s', data[position:position + 8])
        header = 8
        if size == 1:
            if position + 16 > end:
                raise VideoError('truncated box')
            size = struct.unpack('>Q', data[position + 8:position + 16])[0]
            header = 16
        elif size == 0:
            size = end - position
        if size < header or position + size > end:
            raise VideoError('bad box size')
        yield kind, position, position + header, position + size
        position += size


def inspect(data):
    """
    Check `data` is an MP4/QuickTime file and return (duration in seconds, extension). Raises VideoError
    for anything else.
    """
    if len(data) < 16 or data[4:8] != b'ftyp':
        raise VideoError('not an MP4 or QuickTime file')
    brand = data[8:12]
    extension = '.mov' if brand == b'qt  ' else '.mp4'
    duration = None
    for kind, _start, payload, end in _boxes(data, 0, len(data)):
        if kind != b'moov':
            continue
        for child, _cstart, cpayload, cend in _boxes(data, payload, end):
            if child == b'mvhd':
                version = data[cpayload]
                if version == 1:
                    timescale, length = struct.unpack('>IQ', data[cpayload + 20:cpayload + 32])
                else:
                    timescale, length = struct.unpack('>II', data[cpayload + 12:cpayload + 20])
                if timescale:
                    duration = length / timescale
    if duration is None or not 0 < duration < MAX_DURATION_SANE:
        raise VideoError('no readable length')
    return duration, extension


def without_metadata(data):
    """A copy of the file with its metadata boxes (location, camera, owner) renamed to `free`."""
    data = bytearray(data)

    def walk(start, end):
        for kind, box_start, payload, box_end in _boxes(data, start, end):
            if kind in METADATA:
                # Renamed and emptied: a `free` box still holds its bytes, so they're zeroed too.
                data[box_start + 4:box_start + 8] = b'free'
                data[payload:box_end] = bytes(box_end - payload)
            elif kind in CONTAINERS:
                walk(payload, box_end)

    walk(0, len(data))
    return bytes(data)
